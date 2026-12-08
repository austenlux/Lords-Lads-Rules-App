import React from 'react';
import { View, Text, TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { scaleFontSize } from '../utils/scaleFontSize';

const SIRI_DISABLED_MESSAGE =
  'Siri & Dictation must be enabled for on-device speech recognition.\n\n' +
  'Go to Settings → Apple Intelligence & Siri and enable Siri. ' +
  'Then check Settings → General → Keyboard and enable Dictation.';
const MIC_DENIED_MESSAGE =
  "Microphone permission was previously denied. You'll need to enable it manually in your device settings.";

/** Exported for tests: the dialog copy for a given speech/mic error state. */
export function getPermissionDialogCopy(speechPermissionError) {
  const isSiriDisabled = speechPermissionError?.code === 'siri_disabled';
  return {
    title: speechPermissionError ? 'Speech Recognition Required' : 'Microphone Access Required',
    body: isSiriDisabled ? SIRI_DISABLED_MESSAGE : speechPermissionError ? speechPermissionError.message : MIC_DENIED_MESSAGE,
    settingsLabel: isSiriDisabled ? 'Open Siri Settings' : 'Open Settings',
  };
}

/** Modal explaining how to grant microphone / speech recognition access. */
export default function PermissionDialog({ speechPermissionError, accent, titleFontStyle, bodyFontStyle, onDismiss }) {
  const { title, body, settingsLabel } = getPermissionDialogCopy(speechPermissionError);

  const openSettings = () => {
    onDismiss();
    Linking.openURL('App-prefs:General&path=Keyboard').catch(() => Linking.openSettings());
  };

  return (
    <View testID="permission-dialog" style={styles.overlay}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { borderColor: `${accent}40` }]}>
          <Text style={[styles.title, { color: accent }, titleFontStyle]}>{title}</Text>
          <Text style={[styles.body, bodyFontStyle]}>{body}</Text>
          <TouchableOpacity
            testID="permission-open-settings"
            style={[styles.settingsButton, { backgroundColor: accent }]}
            onPress={openSettings}
          >
            <Text style={[styles.settingsButtonText, bodyFontStyle]}>{settingsLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="permission-dismiss" style={styles.dismissButton} onPress={onDismiss}>
            <Text style={[styles.dismissButtonText, bodyFontStyle]}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    backgroundColor: '#1E1E1E',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  title: {
    fontSize: scaleFontSize(18),
    fontWeight: '700',
    marginBottom: 12,
  },
  body: {
    color: '#E0E0E0',
    fontSize: scaleFontSize(15),
    lineHeight: 22,
    marginBottom: 24,
  },
  settingsButton: {
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 10,
  },
  settingsButtonText: {
    color: '#121212',
    fontSize: scaleFontSize(15),
    fontWeight: '700',
  },
  dismissButton: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  dismissButtonText: {
    color: '#888888',
    fontSize: scaleFontSize(14),
  },
});
