/**
 * useGameAssistant
 *
 * Single source of truth for the voice-to-AI-to-voice loop.
 * Orchestrates: permission → STT → on-device AI inference (streaming) → TTS.
 *
 * Returned state
 * ──────────────
 *  isListening    true while the microphone is active and recording
 *  isThinking     true while the AI model is generating a response
 *  partialSpeech  live interim text from the speech recogniser
 *  fullAnswer     AI response, built up token-by-token as chunks arrive
 *  error          human-readable error string, or null when all is well
 *
 * Usage
 * ──────────────
 *  const { isListening, isThinking, partialSpeech, fullAnswer, error, askTheRules } =
 *    useGameAssistant();
 *
 *  // In a FAB press handler:
 *  askTheRules(rulesMarkdown, expansionsMarkdown);
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NativeVoiceAssistantOptional from '../specs/NativeVoiceAssistantOptional';
import { buildGameAssistantPrompt, buildGeminiFullContextPrompt } from '../constants';
import { retrieveRelevantChunks, filterAndMerge, extractRelevantSentences } from '../services/ragService';
import { askGemini, isGeminiConfigured, isCloudLikelyOffline, GEMINI_MODEL, getGeminiUsageStats } from '../services/geminiService';
import { sanitizeTextForSpeech } from '../utils/sanitizeTextForSpeech';
import { logError, logEvent } from '../services/errorLogger';
import { logRetrieval, updateLatestRetrieval, logPostProcessing, logFinalChunks, logSentenceExtraction } from '../services/ragLogger';


const VOICE_STORAGE_KEY = '@lnl_voice_id';
const FORCE_LOCAL_LLM_KEY = '@lnl_force_local_llm';
const VOICE_PREVIEW_TEXT = 'This is a preview of the selected voice.';

const isAndroid = Platform.OS === 'android';
const isIOS = Platform.OS === 'ios';

// ─────────────────────────────────────────── Constants ──

/**
 * Minimum buffer size (chars) before we consider speaking at a phrase boundary
 * (, ; :). Keeps TTS chunks long enough to sound natural.
 */
const PHRASE_SPEAK_THRESHOLD = 40;

const ERRORS = {
  MODEL_UNAVAILABLE: 'The AI model is not supported on this device.',
  MODEL_DOWNLOADING: 'AI model is still downloading. Please try again shortly.',
  NO_SPEECH:         'No speech detected. Please try again.',
  UNEXPECTED:        'An unexpected error occurred. Please try again.',
};

// ─────────────────────────────────────────── Hook ──

export function useGameAssistant() {
  const [isSupported, setIsSupported] = useState(false);
  // askTheRules is a stable callback; it reads on-device support through this ref.
  const isSupportedRef = useRef(false);
  useEffect(() => {
    isSupportedRef.current = isSupported;
  }, [isSupported]);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [partialSpeech, setPartialSpeech] = useState('');
  const [fullAnswer, setFullAnswer] = useState('');
  const [error, setError] = useState(null);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState(null);
  const [messages, setMessages] = useState([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const [cloudLlmStatus, setCloudLlmStatus] = useState({
    keyConfigured: isGeminiConfigured(),
    reachable: null,
    lastCloudResponse: null,
    fallbackCount: 0,
  });
  // 'unknown' | 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'download_failed'
  const [modelStatus, setModelStatus] = useState('unknown');
  // 'unknown' | 'granted' | 'not_granted'
  const [micPermissionStatus, setMicPermissionStatus] = useState('unknown');
  const [speechPermissionStatus, setSpeechPermissionStatus] = useState('unknown');
  const [speechPermissionError, setSpeechPermissionError] = useState(null);
  /** iOS only: parsed getModelDebugInfo() result; null on Android or when missing/failed */
  const [modelDebugInfo, setModelDebugInfo] = useState(null);

  // Prevents concurrent invocations of askTheRules.
  const isBusy = useRef(false);
  // Refs to the in-progress message ids so event callbacks can update them live.
  const activeUserMsgId = useRef(null);
  const activeAssistantMsgId = useRef(null);
  const msgCounter = useRef(0);
  // Accumulates streaming chunks until a sentence/phrase boundary is detected,
  // then speaks the segment sanitized. Mirrors the sentence-buffer logic that
  // previously lived in Kotlin's accumulateAndSpeak().
  const sentenceBufferRef = useRef('');
  const fullAnswerRef = useRef('');
  // Mirror of messages state for use inside askTheRules without adding messages
  // to its useCallback dep array (messages changes on every partial speech result).
  const messagesRef = useRef([]);

  const nextId = () => {
    msgCounter.current += 1;
    return `msg_${msgCounter.current}`;
  };

  // ── Permission refresh (shared by runSetup and AppState listener) ────────

  const refreshPermissions = useCallback(async () => {
    const native = NativeVoiceAssistantOptional;

    if (isIOS) {
      if (!native) return;
      try {
        const status = await native.getMicPermissionStatus();
        if (status === 'granted') {
          setMicPermissionStatus('granted');
        } else if (status === 'denied') {
          setMicPermissionStatus('not_granted');
        } else if (status === 'undetermined') {
          setMicPermissionStatus('undetermined');
        } else {
          setMicPermissionStatus('unknown');
        }
      } catch {
        setMicPermissionStatus('unknown');
      }
      if (typeof native.getSpeechPermissionStatus === 'function') {
        try {
          const speechStatus = await native.getSpeechPermissionStatus();
          setSpeechPermissionStatus(speechStatus);
        } catch {
          setSpeechPermissionStatus('unknown');
        }
      }
    }

    if (isAndroid) {
      try {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        setMicPermissionStatus(granted ? 'granted' : 'not_granted');
      } catch {
        setMicPermissionStatus('not_granted');
      }
    }
  }, []);

  // ── Background setup: model + mic permission (runs once on mount) ────────

  const runSetup = useCallback(async () => {
    const native = NativeVoiceAssistantOptional;

    if (!native) {
      setModelStatus('unavailable');
      setIsSupported(false);
      return;
    }

    await refreshPermissions();

    try {
      logEvent('AI Model', 'Checking model status...');
      const status = await native.checkModelStatus();
      logEvent('AI Model', `Status: ${status}`);
      setModelStatus(status);

      if (isIOS && typeof native.getModelDebugInfo === 'function') {
        try {
          const raw = await native.getModelDebugInfo();
          const parsed = (() => {
            try {
              return typeof raw === 'string' ? JSON.parse(raw) : raw;
            } catch {
              return null;
            }
          })();
          setModelDebugInfo(parsed && typeof parsed === 'object' ? parsed : null);
        } catch {
          setModelDebugInfo(null);
        }
      } else {
        setModelDebugInfo(null);
      }

      if (status === 'available') {
        setIsSupported(true);
        return;
      }

      setIsSupported(false);
    } catch (setupErr) {
      logError('AI Model Setup', setupErr || 'Setup failed', { phase: 'checkModelStatus' });
      setModelStatus('unavailable');
      setIsSupported(false);
    }
  }, [refreshPermissions]);

  const retryModelSetup = useCallback(() => runSetup(), [runSetup]);

  useEffect(() => {
    runSetup();
  }, [runSetup]);

  // Re-check mic permission when the app returns to foreground (e.g. after
  // the user grants it in Settings and switches back).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      refreshPermissions();
    });
    return () => sub.remove();
  }, [refreshPermissions]);

  // ── Gemini preflight probe (runs once on mount) ────────────────────────
  useEffect(() => {
    if (!isGeminiConfigured()) return;
    let cancelled = false;
    (async () => {
      try {
        await askGemini('test');
        if (!cancelled) {
          setCloudLlmStatus(prev => ({ ...prev, reachable: true }));
        }
      } catch {
        if (!cancelled) {
          setCloudLlmStatus(prev => ({ ...prev, reachable: false }));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const requestMicPermission = useCallback(async () => {
    if (isIOS) {
      const native = NativeVoiceAssistantOptional;
      if (!native || typeof native.requestMicPermission !== 'function') return 'denied';
      try {
        const result = await native.requestMicPermission();
        setMicPermissionStatus(result === 'granted' ? 'granted' : 'not_granted');
        return result;
      } catch {
        return 'denied';
      }
    }
    if (isAndroid) {
      try {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        const granted = result === PermissionsAndroid.RESULTS.GRANTED;
        setMicPermissionStatus(granted ? 'granted' : 'not_granted');
        return granted ? 'granted' : 'denied';
      } catch {
        return 'denied';
      }
    }
    return 'denied';
  }, []);

  // ── Voice list + persisted selection (loads once, after TTS is ready) ───

  useEffect(() => {
    const native = NativeVoiceAssistantOptional;
    if (!native) return;
    const load = async () => {
      try {
        const json = await native.getAvailableVoices();
        const { voices, activeVoiceId } = JSON.parse(json);
        setAvailableVoices(voices);

        const savedId = await AsyncStorage.getItem(VOICE_STORAGE_KEY);
        const effectiveId =
          savedId && voices.some((v) => v.id === savedId)
            ? savedId
            : activeVoiceId || null;

        if (effectiveId) {
          setSelectedVoiceId(effectiveId);
          native.setVoice(effectiveId);
        }
      } catch {
        // Silently ignore — voice selection is non-critical.
      }
    };
    const t = setTimeout(load, 1000);
    return () => clearTimeout(t);
  }, []);

  // ── Event subscriptions ──────────────────────────────────────────────────

  useEffect(() => {
    const native = NativeVoiceAssistantOptional;
    if (!native) return;
    const partialSub = native.onSpeechPartialResults(({ value }) => {
      setPartialSpeech(value);
      const id = activeUserMsgId.current;
      if (id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, text: value } : m)),
        );
      }
    });

    const finalSub = native.onSpeechFinalResults(({ value }) => {
      setPartialSpeech(value);
      const id = activeUserMsgId.current;
      if (id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, text: value } : m)),
        );
      }
    });

    const chunkSub = native.onAIChunkReceived(({ chunk }) => {
      // UI update — raw Markdown is preserved for display.
      fullAnswerRef.current += chunk;
      setFullAnswer((prev) => prev + chunk);
      const id = activeAssistantMsgId.current;
      if (id) {
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, text: m.text + chunk } : m)),
        );
      }

      // TTS accumulation — mirrors Kotlin's accumulateAndSpeak().
      sentenceBufferRef.current += chunk;
      const text = sentenceBufferRef.current;

      // 1. Sentence boundary (. ! ?) — speak immediately.
      const sentenceEnd = text.search(/[.!?]/);
      if (sentenceEnd >= 0) {
        const sentence = text.substring(0, sentenceEnd + 1).trim();
        sentenceBufferRef.current = text.substring(sentenceEnd + 1);
        const cleaned = sanitizeTextForSpeech(sentence);
        if (cleaned) native.speak(cleaned);
        return;
      }

      if (text.length >= PHRASE_SPEAK_THRESHOLD) {
        const phraseEnd = text.search(/[,;:]/);
        if (phraseEnd >= 0) {
          const phrase = text.substring(0, phraseEnd + 1).trim();
          sentenceBufferRef.current = text.substring(phraseEnd + 1);
          const cleaned = sanitizeTextForSpeech(phrase);
          if (cleaned) native.speak(cleaned);
        }
      }
    });

    const ttsDoneSub = native.onTTSFinished(() => {
      setIsThinking(false);
      isBusy.current = false;
    });

    return () => {
      partialSub?.remove();
      finalSub?.remove();
      chunkSub?.remove();
      ttsDoneSub?.remove();
    };
  }, []);

  // ── Kill switch ──────────────────────────────────────────────────────────

  /**
   * Immediately stops the assistant: cancels the active inference job,
   * kills TTS, and resets all active state so the FAB returns to idle.
   */
  const stopAssistant = useCallback(() => {
    const native = NativeVoiceAssistantOptional;
    if (!native) return;
    native.stopAssistant();
    sentenceBufferRef.current = '';
    setIsThinking(false);
    setIsListening(false);
    isBusy.current = false;
    // If STT was still in progress the user bubble has no confirmed text — remove it.
    // Delay by 250ms so the modal's 200ms fade-out animation completes first,
    // preventing the bubble from visibly disappearing before the modal is hidden.
    if (activeUserMsgId.current) {
      const staleId = activeUserMsgId.current;
      activeUserMsgId.current = null;
      setTimeout(() => {
        setMessages((prev) => prev.filter((m) => m.id !== staleId));
      }, 250);
    }
    activeAssistantMsgId.current = null;
  }, []);

  // ── Voice preview ────────────────────────────────────────────────────────

  /**
   * Selects [voiceId], persists it, and speaks a short preview phrase
   * so the user can hear the voice immediately after tapping.
   */
  const previewVoice = useCallback(async (voiceId) => {
    const native = NativeVoiceAssistantOptional;
    if (!native) return;
    native.stopSpeaking();
    native.setVoice(voiceId);
    setSelectedVoiceId(voiceId);
    native.speak(VOICE_PREVIEW_TEXT);
    try {
      await AsyncStorage.setItem(VOICE_STORAGE_KEY, voiceId);
    } catch {
      // Persist failure is non-critical.
    }
  }, []);

  // ── Main loop ────────────────────────────────────────────────────────────

  /**
   * Runs the full voice-to-AI-to-voice loop.
   *
   * @param {object} ragIndex  The index object returned by ragService.buildIndex().
   */
  const askTheRules = useCallback(
    async (ragIndex) => {
      const native = NativeVoiceAssistantOptional;
      if (!native) return;
      if (isBusy.current) return;

      isBusy.current = true;
      sentenceBufferRef.current = '';
      setError(null);
      setSpeechPermissionError(null);
      setFullAnswer('');
      fullAnswerRef.current = '';
      setPartialSpeech('');

      try {
        const userMsgId = nextId();
        activeUserMsgId.current = userMsgId;
        setMessages((prev) => [...prev, { id: userMsgId, role: 'user', text: '' }]);
        setIsListening(true);
        logEvent('Voice', 'startListening called');
        const spokenQuestion = await native.startListening();
        logEvent('Voice', `startListening resolved: "${spokenQuestion?.substring(0, 50) ?? ''}"`);
        setIsListening(false);

        activeUserMsgId.current = null;

        if (!spokenQuestion?.trim()) {
          setMessages((prev) => prev.filter((m) => m.id !== userMsgId));
          setError(ERRORS.NO_SPEECH);
          isBusy.current = false;
          return;
        }

        // Ensure the bubble has the final confirmed text.
        setMessages((prev) =>
          prev.map((m) => (m.id === userMsgId ? { ...m, text: spokenQuestion } : m)),
        );

        // 2. Build prompt and query ────────────────────────────────────────
        const assistantMsgId = nextId();
        activeAssistantMsgId.current = assistantMsgId;

        const historySnapshot = messagesRef.current
          .filter((m) => m.text?.trim())
          .map((m) => ({ role: m.role, text: m.text }));

        setMessages((prev) => [...prev, { id: assistantMsgId, role: 'assistant', text: '' }]);
        setIsThinking(true);

        // ── Cloud-first: skip RAG entirely, send full rules to Gemini ──
        let usedCloud = false;
        let cloudFailReason = null;
        const forceLocal = (await AsyncStorage.getItem(FORCE_LOCAL_LLM_KEY)) === 'true';

        // Skip the cloud after a recent connection failure — but only when an on-device
        // model exists to answer instead; cloud-only devices keep retrying the cloud.
        const skipCloudOffline = isCloudLikelyOffline() && isSupportedRef.current;
        if (forceLocal) {
          cloudFailReason = 'Force Local LLM enabled';
        } else if (!isGeminiConfigured()) {
          cloudFailReason = 'API key not configured';
        } else if (skipCloudOffline) {
          cloudFailReason = 'Offline (recent connection failure) — using on-device model';
          logEvent('Voice', cloudFailReason);
          setCloudLlmStatus(prev => ({
            ...prev,
            fallbackCount: prev.fallbackCount + 1,
            lastFallbackReason: cloudFailReason,
          }));
        }

        if (!forceLocal && isGeminiConfigured() && !skipCloudOffline) {
          try {
            const rawRules = ragIndex?.rawRules || '';
            const rawExpansions = ragIndex?.rawExpansions || '';
            const rawStump = ragIndex?.rawStump || '';
            const totalChars = rawRules.length + rawExpansions.length + rawStump.length;

            logEvent('Voice', `Gemini API call started (full context: ${totalChars} chars)`);
            const geminiT0 = Date.now();

            native.playThinkingSound();
            const geminiPrompt = buildGeminiFullContextPrompt(rawRules, rawExpansions, rawStump, historySnapshot, spokenQuestion);
            const geminiResponse = await askGemini(geminiPrompt);
            native.stopThinkingSound();
            const geminiElapsed = Date.now() - geminiT0;
            logEvent('Voice', `Gemini API response received (${geminiElapsed}ms)`);

            logRetrieval({
              question: spokenQuestion,
              keywords: [],
              topK: 0,
              allScoredChunks: [],
              selectedChunks: [],
              cloudFullContext: true,
            });
            updateLatestRetrieval({
              totalContextChars: totalChars,
              promptLength: geminiPrompt.length,
              aiResponse: geminiResponse,
              responseSource: 'cloud',
              modelName: GEMINI_MODEL,
              cloudResponseTimeMs: geminiElapsed,
            });

            fullAnswerRef.current = geminiResponse;
            setFullAnswer(geminiResponse);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: geminiResponse, source: 'cloud' } : m)),
            );

            setCloudLlmStatus(prev => ({
              ...prev,
              lastCloudResponse: new Date().toLocaleString(),
            }));

            const cleaned = sanitizeTextForSpeech(geminiResponse);
            if (cleaned) native.speak(cleaned);
            native.markSpeechQueueComplete();
            usedCloud = true;
          } catch (geminiErr) {
            native.stopThinkingSound();
            cloudFailReason = geminiErr.message;
            logEvent('Voice', `Gemini API failed — falling back to on-device: ${cloudFailReason}`);
            setCloudLlmStatus(prev => ({
              ...prev,
              fallbackCount: prev.fallbackCount + 1,
              lastFallbackReason: cloudFailReason,
            }));
          }
        }

        if (!usedCloud) {
          // On-device fallback: run full RAG pipeline (tiny context window).
          let searchQuery = spokenQuestion;
          const lastUserMsg = [...historySnapshot].reverse().find(m => m.role === 'user');
          if (lastUserMsg?.text) {
            searchQuery = `${lastUserMsg.text} ${spokenQuestion}`;
          }

          const rawChunks = ragIndex ? retrieveRelevantChunks(ragIndex, searchQuery) : [];
          if (!ragIndex) {
            logRetrieval({
              question: spokenQuestion,
              keywords: [],
              topK: 0,
              allScoredChunks: [],
              selectedChunks: [],
              noIndex: true,
            });
          }
          logEvent('RAG', `Retrieved ${rawChunks.length} raw chunks${ragIndex ? '' : ' [index not ready]'}`, {
            query: spokenQuestion.substring(0, 80),
            chunks: rawChunks.map(c => ({ heading: c.heading, score: Math.round(c.score * 100) / 100 })),
          });

          const { chunks: mergedChunks, log: postProcessLog } = filterAndMerge(rawChunks);
          logPostProcessing(postProcessLog);
          logFinalChunks(mergedChunks);

          const { chunks, log: extractionLog } = extractRelevantSentences(mergedChunks, searchQuery);
          logSentenceExtraction(extractionLog);

          const totalContextChars = chunks.reduce((s, c) => s + c.content.length, 0);
          logEvent('RAG', `Post-processed: ${rawChunks.length} → ${mergedChunks.length} merged → ${chunks.length} extracted (${totalContextChars} chars)`);

          const fullPrompt = buildGameAssistantPrompt(chunks, historySnapshot, spokenQuestion);

          updateLatestRetrieval({
            totalContextChars,
            promptLength: fullPrompt.length,
            postProcessing: postProcessLog,
            cloudFallbackReason: cloudFailReason,
          });

          logEvent('Voice', `askQuestion called — on-device (prompt length: ${fullPrompt.length})`);

          try {
            await native.askQuestion(fullPrompt);
            const aiResponse = fullAnswerRef.current;
            logEvent('Voice', aiResponse
              ? `askQuestion resolved (${aiResponse.length} chars)`
              : 'askQuestion resolved with EMPTY response — model returned no content');
            updateLatestRetrieval({ aiResponse, responseSource: 'on-device' });

            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, source: 'on-device' } : m)),
            );

            const remaining = sentenceBufferRef.current.trim();
            sentenceBufferRef.current = '';
            if (remaining) {
              const cleaned = sanitizeTextForSpeech(remaining);
              if (cleaned) native.speak(cleaned);
            }
            native.markSpeechQueueComplete();
          } catch (localErr) {
            const localMsg = localErr?.message ?? 'Unknown error';
            logEvent('Voice', `On-device LLM failed: ${localMsg}`);
            logError('Voice Assistant', localErr, { phase: 'on-device-inference' });

            const isUnsafe = /unsafe/i.test(localMsg);
            const userFacingError = isUnsafe
              ? 'Sorry, the AI safety filter blocked this question. Try rephrasing it, or try again later when cloud AI is available.'
              : `Sorry, I couldn't answer that question. (${localMsg})`;

            updateLatestRetrieval({
              aiResponse: `[ERROR] ${localMsg}`,
              responseSource: 'on-device',
            });

            fullAnswerRef.current = userFacingError;
            setFullAnswer(userFacingError);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: userFacingError, source: 'error', errorSource: 'local' } : m)),
            );

            sentenceBufferRef.current = '';
            setIsThinking(false);
            isBusy.current = false;
            activeAssistantMsgId.current = null;
            return;
          }
        }

      } catch (err) {
        const msg = err?.message ?? '';
        const code = err?.code ?? '';
        logEvent('Voice', `Error: code=${code} msg=${msg}`);
        if (msg === 'Assistant stopped by user') {
          // User pressed X — stopAssistant already reset state, nothing to do.
        } else if (['speech_denied', 'speech_restricted', 'speech_not_determined', 'siri_disabled', 'no_on_device'].includes(code)) {
          setSpeechPermissionError({ code, message: msg });
          setSpeechPermissionStatus(code);
          if (activeUserMsgId.current) {
            const staleId = activeUserMsgId.current;
            activeUserMsgId.current = null;
            setMessages((prev) => prev.filter((m) => m.id !== staleId));
          }
          setIsListening(false);
          setIsThinking(false);
          isBusy.current = false;
        } else if (code === 'insufficient_permissions' || msg.includes('permission denied')) {
          setMicPermissionStatus('not_granted');
          if (activeUserMsgId.current) {
            const staleId = activeUserMsgId.current;
            activeUserMsgId.current = null;
            setMessages((prev) => prev.filter((m) => m.id !== staleId));
          }
          setIsListening(false);
          setIsThinking(false);
          isBusy.current = false;
        } else if (code === 'MODEL_NOT_AVAILABLE') {
          if (activeAssistantMsgId.current) {
            const staleId = activeAssistantMsgId.current;
            activeAssistantMsgId.current = null;
            setMessages((prev) => prev.filter((m) => m.id !== staleId));
          }
          setError('Apple Intelligence is not enabled. Enable it in Settings → Apple Intelligence & Siri.');
          setIsListening(false);
          setIsThinking(false);
          isBusy.current = false;
        } else if (msg === 'speech_timeout' || msg === 'no_match') {
          if (activeUserMsgId.current) {
            const staleId = activeUserMsgId.current;
            activeUserMsgId.current = null;
            setMessages((prev) => prev.filter((m) => m.id !== staleId));
          }
          setIsListening(false);
          setIsThinking(false);
          isBusy.current = false;
        } else {
          if (activeAssistantMsgId.current) {
            const staleId = activeAssistantMsgId.current;
            activeAssistantMsgId.current = null;
            setMessages((prev) => prev.filter((m) => m.id !== staleId));
          }
          logError('Voice Assistant', err, { phase: 'askTheRules' });
          setError(msg || ERRORS.UNEXPECTED);
          setIsListening(false);
          setIsThinking(false);
          isBusy.current = false;
        }
      }
    },
    [],
  );

  // ── Public API ───────────────────────────────────────────────────────────

  return {
    /** true only if device supports on-device AI */
    isSupported,
    /** true while the microphone is active */
    isListening,
    /** true while the AI model is generating a response */
    isThinking,
    /** convenience: true when the assistant is doing anything */
    isActive: isListening || isThinking,
    /** live interim speech-to-text text */
    partialSpeech,
    /** full AI response, streamed in token-by-token */
    fullAnswer,
    /** human-readable error, or null */
    error,
    /** trigger the full voice loop with the rules markdown as context */
    askTheRules,
    /** list of available offline TTS voices; empty on unsupported devices */
    availableVoices,
    /** currently selected voice id, or null for system default */
    selectedVoiceId,
    /** select a voice, persist it, and play a short preview phrase */
    previewVoice,
    /** immediately stop inference + TTS, clear messages, and return to idle */
    stopAssistant,
    /** live conversation: [{id, role:'user'|'assistant', text}] */
    messages,
    /** raw model status for the debug panel */
    modelStatus,
    /** mic permission status for the debug panel: 'unknown'|'granted'|'not_granted' */
    micPermissionStatus,
    /** triggers the OS-level mic permission prompt; returns 'granted'|'denied' */
    requestMicPermission,
    /** speech recognition permission: 'unknown'|'granted'|'denied'|'restricted'|'undetermined' */
    speechPermissionStatus,
    /** non-null when speech recognition permission is denied/restricted; { code, message } */
    speechPermissionError,
    /** clear the speech permission error (e.g. after the user dismisses the dialog) */
    clearSpeechPermissionError: () => setSpeechPermissionError(null),
    /** re-runs the full model + mic setup flow; useful from the debug panel */
    retryModelSetup,
    /** iOS only: parsed getModelDebugInfo(); null on Android or when missing/failed */
    modelDebugInfo,
    /** Cloud LLM status for the debug panel */
    cloudLlmStatus,
    /** Local usage stats for the Gemini API (calls this session, last minute, rate limits) */
    geminiUsageStats: getGeminiUsageStats,
  };
}
