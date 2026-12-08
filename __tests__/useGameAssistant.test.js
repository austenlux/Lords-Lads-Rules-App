import { renderHook, act } from '@testing-library/react-native';
import { Platform, PermissionsAndroid } from 'react-native';

// Mock NativeVoiceAssistant before importing the hook.
const mockNativeModule = {
  checkModelStatus: jest.fn(),
  downloadModel: jest.fn(),
  getMicPermissionStatus: jest.fn(),
  getModelDebugInfo: jest.fn(),
  startListening: jest.fn(),
  stopListening: jest.fn(),
  askQuestion: jest.fn(),
  speak: jest.fn(),
  stopSpeaking: jest.fn(),
  stopAssistant: jest.fn(),
  getAvailableVoices: jest.fn(),
  setVoice: jest.fn(),
  setThinkingSoundEnabled: jest.fn(),
  playThinkingSound: jest.fn(),
  stopThinkingSound: jest.fn(),
  markSpeechQueueComplete: jest.fn(),
  onSpeechPartialResults: jest.fn(() => ({ remove: jest.fn() })),
  onSpeechFinalResults: jest.fn(() => ({ remove: jest.fn() })),
  onAIChunkReceived: jest.fn(() => ({ remove: jest.fn() })),
  onTTSFinished: jest.fn(() => ({ remove: jest.fn() })),
};

jest.mock('../src/specs/NativeVoiceAssistantOptional', () => ({ __esModule: true, default: mockNativeModule }));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('../src/constants', () => ({
  buildGameAssistantPrompt: jest.fn(() => 'mock_prompt'),
  buildGeminiFullContextPrompt: jest.fn(() => 'mock_gemini_prompt'),
}));

jest.mock('../src/utils/sanitizeTextForSpeech', () => ({
  sanitizeTextForSpeech: jest.fn((t) => t),
}));

jest.mock('../src/services/ragService', () => ({
  retrieveRelevantChunks: jest.fn(() => []),
  filterAndMerge: jest.fn(() => ({ chunks: [], log: {} })),
  extractRelevantSentences: jest.fn(() => ({ chunks: [], log: {} })),
}));

jest.mock('../src/services/geminiService', () => ({
  askGemini: jest.fn(() => Promise.resolve('mock gemini response')),
  isGeminiConfigured: jest.fn(() => false),
  isCloudLikelyOffline: jest.fn(() => false),
  GEMINI_MODEL: 'mock-model',
  getGeminiUsageStats: jest.fn(() => ({})),
}));

jest.mock('../src/services/errorLogger', () => ({
  logError: jest.fn(),
  logEvent: jest.fn(),
}));

jest.mock('../src/services/ragLogger', () => ({
  logRetrieval: jest.fn(),
  updateLatestRetrieval: jest.fn(),
  logPostProcessing: jest.fn(),
  logFinalChunks: jest.fn(),
  logSentenceExtraction: jest.fn(),
}));

const { useGameAssistant } = require('../src/hooks/useGameAssistant');

/** Run timers and flush microtasks so async hook state updates run inside act(). */
async function flushTimersAndMicrotasks() {
  await jest.runAllTimersAsync();
  await Promise.resolve();
  await Promise.resolve();
}

describe('useGameAssistant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Platform.OS = 'android';
    mockNativeModule.checkModelStatus.mockResolvedValue('available');
    mockNativeModule.getAvailableVoices.mockResolvedValue(
      JSON.stringify({ voices: [], activeVoiceId: '' }),
    );
    PermissionsAndroid.check = jest.fn().mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns initial state with all expected keys', async () => {
    const { result } = renderHook(() => useGameAssistant());

    expect(result.current).toHaveProperty('isSupported');
    expect(result.current).toHaveProperty('isListening');
    expect(result.current).toHaveProperty('isThinking');
    expect(result.current).toHaveProperty('isActive');
    expect(result.current).toHaveProperty('partialSpeech');
    expect(result.current).toHaveProperty('fullAnswer');
    expect(result.current).toHaveProperty('error');
    expect(result.current).toHaveProperty('askTheRules');
    expect(result.current).toHaveProperty('stopAssistant');
    expect(result.current).toHaveProperty('messages');
    expect(result.current).toHaveProperty('modelStatus');
    expect(result.current).toHaveProperty('micPermissionStatus');
    expect(result.current).toHaveProperty('availableVoices');
    expect(result.current).toHaveProperty('selectedVoiceId');
    expect(result.current).toHaveProperty('previewVoice');
    expect(result.current).toHaveProperty('retryModelSetup');
    expect(result.current).toHaveProperty('modelDebugInfo');

    // Let mount-time async setup settle inside act().
    await act(async () => {
      await flushTimersAndMicrotasks();
    });
  });

  it('sets isSupported=true when model is available (Android)', async () => {
    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.isSupported).toBe(true);
    expect(result.current.modelStatus).toBe('available');
  });

  it('sets isSupported=false when model is unavailable', async () => {
    mockNativeModule.checkModelStatus.mockResolvedValue('unavailable');

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.isSupported).toBe(false);
    expect(result.current.modelStatus).toBe('unavailable');
  });

  it('sets micPermissionStatus correctly on iOS via native module', async () => {
    Platform.OS = 'ios';
    mockNativeModule.getMicPermissionStatus.mockResolvedValue('granted');

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(mockNativeModule.getMicPermissionStatus).toHaveBeenCalled();
    expect(result.current.micPermissionStatus).toBe('granted');
  });

  it('sets micPermissionStatus to not_granted when iOS permission denied', async () => {
    Platform.OS = 'ios';
    mockNativeModule.getMicPermissionStatus.mockResolvedValue('denied');

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(mockNativeModule.getMicPermissionStatus).toHaveBeenCalled();
    expect(result.current.micPermissionStatus).toBe('not_granted');
  });

  it('sets micPermissionStatus to undetermined when iOS permission undetermined', async () => {
    Platform.OS = 'ios';
    mockNativeModule.getMicPermissionStatus.mockResolvedValue('undetermined');

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(mockNativeModule.getMicPermissionStatus).toHaveBeenCalled();
    expect(result.current.micPermissionStatus).toBe('undetermined');
  });

  it('subscribes to all native events on mount', async () => {
    renderHook(() => useGameAssistant());

    expect(mockNativeModule.onSpeechPartialResults).toHaveBeenCalled();
    expect(mockNativeModule.onSpeechFinalResults).toHaveBeenCalled();
    expect(mockNativeModule.onAIChunkReceived).toHaveBeenCalled();
    expect(mockNativeModule.onTTSFinished).toHaveBeenCalled();

    await act(async () => {
      await flushTimersAndMicrotasks();
    });
  });

  it('stopAssistant calls native stopAssistant and resets state', async () => {
    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    act(() => {
      result.current.stopAssistant();
    });

    expect(mockNativeModule.stopAssistant).toHaveBeenCalled();
    expect(result.current.isListening).toBe(false);
    expect(result.current.isThinking).toBe(false);
  });

  it('exposes modelDebugInfo null on Android', async () => {
    Platform.OS = 'android';
    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.modelDebugInfo).toBeNull();
  });

  it('exposes modelDebugInfo on iOS when getModelDebugInfo returns valid JSON', async () => {
    Platform.OS = 'ios';
    const debugPayload = { iosVersion: '18.0', modelAvailability: 'available' };
    mockNativeModule.getModelDebugInfo.mockResolvedValue(JSON.stringify(debugPayload));

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(mockNativeModule.getModelDebugInfo).toHaveBeenCalled();
    expect(result.current.modelDebugInfo).toEqual(debugPayload);
  });

  it('sets modelDebugInfo null on iOS when getModelDebugInfo rejects', async () => {
    Platform.OS = 'ios';
    mockNativeModule.getModelDebugInfo.mockRejectedValue(new Error('native error'));

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.modelDebugInfo).toBeNull();
  });

  it('cloudLlmStatus.reachable starts null and becomes true when probe succeeds', async () => {
    const { isGeminiConfigured, askGemini } = require('../src/services/geminiService');
    isGeminiConfigured.mockReturnValue(true);
    askGemini.mockResolvedValue('ok');

    const { result } = renderHook(() => useGameAssistant());

    expect(result.current.cloudLlmStatus.reachable).toBeNull();

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.cloudLlmStatus.reachable).toBe(true);
    expect(askGemini).toHaveBeenCalledWith('test');
  });

  it('cloudLlmStatus.reachable becomes false when probe fails', async () => {
    const { isGeminiConfigured, askGemini } = require('../src/services/geminiService');
    isGeminiConfigured.mockReturnValue(true);
    askGemini.mockRejectedValue(new Error('network error'));

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.cloudLlmStatus.reachable).toBe(false);
  });

  it('skips probe when Gemini is not configured', async () => {
    const { isGeminiConfigured, askGemini } = require('../src/services/geminiService');
    isGeminiConfigured.mockReturnValue(false);
    askGemini.mockClear();

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(askGemini).not.toHaveBeenCalled();
    expect(result.current.cloudLlmStatus.reachable).toBeNull();
  });

  it('retryModelSetup re-checks model status', async () => {
    mockNativeModule.checkModelStatus.mockResolvedValue('unavailable');

    const { result } = renderHook(() => useGameAssistant());

    await act(async () => {
      await flushTimersAndMicrotasks();
    });

    expect(result.current.modelStatus).toBe('unavailable');

    mockNativeModule.checkModelStatus.mockResolvedValue('available');

    await act(async () => {
      await result.current.retryModelSetup();
    });

    expect(result.current.modelStatus).toBe('available');
  });
});

describe('useGameAssistant — answer routing (cloud first, on-device fallback)', () => {
  const gemini = require('../src/services/geminiService');
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  const RAG_INDEX = { totalChunks: 1, rawRules: 'rules', rawExpansions: '', rawStump: 'stump' };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Platform.OS = 'android';
    mockNativeModule.checkModelStatus.mockResolvedValue('available');
    mockNativeModule.getAvailableVoices.mockResolvedValue(JSON.stringify({ voices: [], activeVoiceId: '' }));
    mockNativeModule.startListening.mockResolvedValue('How do I win?');
    mockNativeModule.askQuestion.mockResolvedValue('On-device answer.');
    PermissionsAndroid.check = jest.fn().mockResolvedValue(true);
    gemini.isGeminiConfigured.mockReturnValue(true);
    gemini.isCloudLikelyOffline.mockReturnValue(false);
    gemini.askGemini.mockResolvedValue('Cloud answer.');
    AsyncStorage.getItem.mockResolvedValue(null);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function ask() {
    const hook = renderHook(() => useGameAssistant());
    await act(async () => {
      await flushTimersAndMicrotasks();
    });
    gemini.askGemini.mockClear(); // ignore the mount-time reachability probe
    await act(async () => {
      const pending = hook.result.current.askTheRules(RAG_INDEX);
      await flushTimersAndMicrotasks();
      await pending;
    });
    return hook;
  }

  const lastAssistantMessage = (result) =>
    [...result.current.messages].reverse().find((m) => m.role === 'assistant');

  it('answers from cloud Gemini when online and configured', async () => {
    const { result } = await ask();
    expect(gemini.askGemini).toHaveBeenCalledWith('mock_gemini_prompt');
    expect(mockNativeModule.askQuestion).not.toHaveBeenCalled();
    expect(lastAssistantMessage(result)).toMatchObject({ text: 'Cloud answer.', source: 'cloud' });
  });

  it('falls back to the on-device model when the cloud call fails', async () => {
    gemini.askGemini.mockRejectedValue(new Error('Network request failed'));
    await ask();
    expect(gemini.askGemini).toHaveBeenCalledTimes(1);
    expect(mockNativeModule.askQuestion).toHaveBeenCalledTimes(1);
  });

  it('skips the cloud while recently offline when an on-device model is available', async () => {
    gemini.isCloudLikelyOffline.mockReturnValue(true);
    const { result } = await ask();
    expect(gemini.askGemini).not.toHaveBeenCalled();
    expect(mockNativeModule.askQuestion).toHaveBeenCalledTimes(1);
    expect(result.current.cloudLlmStatus.lastFallbackReason).toMatch(/Offline/);
  });

  it('still tries the cloud while recently offline when there is no on-device model', async () => {
    mockNativeModule.checkModelStatus.mockResolvedValue('unavailable');
    gemini.isCloudLikelyOffline.mockReturnValue(true);
    await ask();
    expect(gemini.askGemini).toHaveBeenCalledWith('mock_gemini_prompt');
  });

  it('uses the on-device model when no API key is configured', async () => {
    gemini.isGeminiConfigured.mockReturnValue(false);
    await ask();
    expect(gemini.askGemini).not.toHaveBeenCalled();
    expect(mockNativeModule.askQuestion).toHaveBeenCalledTimes(1);
  });

  it('uses the on-device model when Force Local LLM is enabled', async () => {
    AsyncStorage.getItem.mockImplementation((key) =>
      Promise.resolve(/force/i.test(key) ? 'true' : null),
    );
    await ask();
    expect(gemini.askGemini).not.toHaveBeenCalled();
    expect(mockNativeModule.askQuestion).toHaveBeenCalledTimes(1);
  });

  it('does not query any model when no speech was heard', async () => {
    mockNativeModule.startListening.mockResolvedValue('   ');
    await ask();
    expect(gemini.askGemini).not.toHaveBeenCalled();
    expect(mockNativeModule.askQuestion).not.toHaveBeenCalled();
  });
});

