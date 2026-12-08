import React from 'react';
import { View, Image, Dimensions, Platform, StyleSheet } from 'react-native';

const LOGO_SIZE_RATIO = 0.9;
/** Android: Metro-bundled greyscale logo. iOS draws its background logo natively. */
const BG_LOGO_ANDROID = require('../../assets/logo_dark_greyscale.png');

export function getLogoLayout() {
  const { width, height } = Dimensions.get('window');
  const logoSize = Math.min(width, height) * LOGO_SIZE_RATIO;
  return {
    logoSize,
    logoLeft: (width - logoSize) / 2,
    logoTop: (height - logoSize) / 2,
  };
}

/** Centered greyscale logo with a dark overlay behind all tabs (Android only). */
export default function BackgroundLogo() {
  if (Platform.OS === 'ios') return null;
  const { logoSize, logoLeft, logoTop } = getLogoLayout();
  return (
    <>
      <Image
        testID="background-logo"
        source={BG_LOGO_ANDROID}
        style={{ position: 'absolute', width: logoSize, height: logoSize, left: logoLeft, top: logoTop }}
        resizeMode="contain"
      />
      <View style={[StyleSheet.absoluteFillObject, styles.overlay]} pointerEvents="none" />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(18, 18, 18, 0.7)' },
});
