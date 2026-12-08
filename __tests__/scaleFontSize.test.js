import { Dimensions } from 'react-native';
import { scaleFontSize, scaleSize } from '../src/utils/scaleFontSize';

function mockWindowWidth(width) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 900, scale: 2, fontScale: 1 });
}

describe('scaleFontSize', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the size unchanged at the 443pt base width', () => {
    mockWindowWidth(443);
    expect(scaleFontSize(16)).toBe(16);
  });

  it('never scales up on screens wider than the base width', () => {
    mockWindowWidth(1024);
    expect(scaleFontSize(16)).toBe(16);
  });

  it('scales down proportionally on narrower screens', () => {
    mockWindowWidth(221.5);
    expect(scaleFontSize(20)).toBe(10);
  });

  it('rounds to the nearest integer', () => {
    mockWindowWidth(375);
    // 16 * 375 / 443 = 13.54...
    expect(scaleFontSize(16)).toBe(14);
  });

  it('reads the window size on every call', () => {
    mockWindowWidth(443);
    expect(scaleFontSize(40)).toBe(40);
    mockWindowWidth(221.5);
    expect(scaleFontSize(40)).toBe(20);
    expect(Dimensions.get).toHaveBeenCalledWith('window');
  });

  it('exports scaleSize as an alias', () => {
    expect(scaleSize).toBe(scaleFontSize);
  });
});
