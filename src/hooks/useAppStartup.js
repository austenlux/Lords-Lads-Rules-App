import { useEffect } from 'react';
import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const SPLASH_MIN_MS = 1000;

/** AsyncStorage keys from the removed AI-summary feature; cleared on every launch. */
export const LEGACY_SUMMARY_KEYS = [
  '@cache_rules_summary',
  '@cache_expansions_summary',
  '@cache_rules_summary_hash',
  '@cache_expansions_summary_hash',
  '@lnl_show_summary_enabled',
];

/** One-time launch tasks: dismiss the native splash after a minimum time, purge legacy keys. */
export function useAppStartup() {
  useEffect(() => {
    const t = setTimeout(() => {
      if (Platform.OS === 'ios') {
        NativeModules.NativeSplashScreen?.dismiss();
      } else {
        NativeModules.NativeSplashScreen?.hide();
      }
    }, SPLASH_MIN_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    AsyncStorage.multiRemove(LEGACY_SUMMARY_KEYS).catch(() => {});
  }, []);
}
