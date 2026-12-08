import React from 'react';
import { View, StyleSheet } from 'react-native';
import VoiceAssistantModal from './VoiceAssistantModal';
import VoiceAssistantFAB from './VoiceAssistantFAB';

/** Floating assistant: conversation panel plus the mic button, above the tab bar. */
export default function AssistantOverlay({
  messages,
  isConvoOpen,
  isListening,
  isThinking,
  isActive,
  bottomOffset,
  onStart,
  onStop,
}) {
  return (
    <View testID="assistant-overlay" pointerEvents="box-none" style={styles.container}>
      <VoiceAssistantModal messages={messages} isOpen={isConvoOpen} fabBottom={bottomOffset} />
      <View pointerEvents="box-none" style={[styles.fabWrapper, { bottom: bottomOffset }]}>
        <VoiceAssistantFAB
          isListening={isListening}
          isThinking={isThinking}
          isActive={isActive}
          hasConversation={isConvoOpen}
          onPress={onStart}
          onStop={onStop}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 0, zIndex: 10 },
  fabWrapper: { position: 'absolute', right: 20 },
});
