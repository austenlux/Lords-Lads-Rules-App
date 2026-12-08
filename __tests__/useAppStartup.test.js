import { NativeModules, Platform } from 'react-native';
import { renderHook, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppStartup, SPLASH_MIN_MS, LEGACY_SUMMARY_KEYS } from '../src/hooks/useAppStartup';

describe('useAppStartup', () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    NativeModules.NativeSplashScreen = { dismiss: jest.fn(), hide: jest.fn() };
  });
  afterEach(() => {
    jest.useRealTimers();
    Platform.OS = originalOS;
    delete NativeModules.NativeSplashScreen;
  });

  it('iOS: dismisses the splash only after the minimum splash time', () => {
    Platform.OS = 'ios';
    renderHook(() => useAppStartup());
    act(() => jest.advanceTimersByTime(SPLASH_MIN_MS - 1));
    expect(NativeModules.NativeSplashScreen.dismiss).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(NativeModules.NativeSplashScreen.dismiss).toHaveBeenCalledTimes(1);
    expect(NativeModules.NativeSplashScreen.hide).not.toHaveBeenCalled();
  });

  it('Android: hides the splash after the minimum splash time', () => {
    Platform.OS = 'android';
    renderHook(() => useAppStartup());
    act(() => jest.advanceTimersByTime(SPLASH_MIN_MS));
    expect(NativeModules.NativeSplashScreen.hide).toHaveBeenCalledTimes(1);
  });

  it('does not touch the splash if unmounted first', () => {
    const { unmount } = renderHook(() => useAppStartup());
    unmount();
    act(() => jest.advanceTimersByTime(SPLASH_MIN_MS * 2));
    expect(NativeModules.NativeSplashScreen.dismiss).not.toHaveBeenCalled();
    expect(NativeModules.NativeSplashScreen.hide).not.toHaveBeenCalled();
  });

  it('tolerates a missing native splash module', () => {
    delete NativeModules.NativeSplashScreen;
    renderHook(() => useAppStartup());
    expect(() => act(() => jest.advanceTimersByTime(SPLASH_MIN_MS))).not.toThrow();
  });

  it('purges legacy AI-summary keys on launch', () => {
    const spy = jest.spyOn(AsyncStorage, 'multiRemove');
    renderHook(() => useAppStartup());
    expect(spy).toHaveBeenCalledWith(LEGACY_SUMMARY_KEYS);
    spy.mockRestore();
  });
});
