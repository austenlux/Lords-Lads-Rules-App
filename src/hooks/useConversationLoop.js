import { useCallback, useEffect, useRef, useState } from 'react';

/** Pause between the assistant finishing and the next listening turn starting. */
export const AUTO_CONTINUE_DELAY_MS = 600;

/**
 * Owns the hands-free conversation: starting (with mic permission), stopping,
 * auto-starting the next listening turn after each answer, and the permission dialog.
 */
export function useConversationLoop({
  askTheRules,
  stopAssistant,
  isThinking,
  isListening,
  micPermissionStatus,
  requestMicPermission,
  clearSpeechPermissionError,
  ragIndexRef,
}) {
  const [isConvoOpen, setIsConvoOpen] = useState(false);
  const [showMicDialog, setShowMicDialog] = useState(false);
  const prevIsThinkingRef = useRef(false);
  // Latest askTheRules, so the delayed auto-continue never calls a stale closure.
  const askTheRulesRef = useRef(askTheRules);

  useEffect(() => {
    askTheRulesRef.current = askTheRules;
  }, [askTheRules]);

  // Auto-start the next turn when isThinking goes true→false while the convo is open.
  useEffect(() => {
    const wasThinking = prevIsThinkingRef.current;
    prevIsThinkingRef.current = isThinking;
    if (wasThinking && !isThinking && isConvoOpen && !isListening) {
      const timer = setTimeout(() => {
        askTheRulesRef.current?.(ragIndexRef.current);
      }, AUTO_CONTINUE_DELAY_MS);
      return () => clearTimeout(timer);
    }
  }, [isThinking, isConvoOpen, isListening, ragIndexRef]);

  const startConversation = useCallback(async () => {
    if (micPermissionStatus !== 'granted') {
      const result = await requestMicPermission();
      if (result !== 'granted') {
        setShowMicDialog(true);
        return;
      }
    }
    setIsConvoOpen(true);
    askTheRules(ragIndexRef.current);
  }, [micPermissionStatus, requestMicPermission, askTheRules, ragIndexRef]);

  const stopConversation = useCallback(() => {
    setIsConvoOpen(false);
    stopAssistant();
  }, [stopAssistant]);

  const dismissPermissionDialog = useCallback(() => {
    setShowMicDialog(false);
    clearSpeechPermissionError();
    setIsConvoOpen(false);
  }, [clearSpeechPermissionError]);

  return { isConvoOpen, showMicDialog, startConversation, stopConversation, dismissPermissionDialog };
}
