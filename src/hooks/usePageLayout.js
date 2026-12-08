import { useCallback, useState } from 'react';
import { Dimensions, Platform } from 'react-native';
import { TAB_BAR_HEIGHT } from '../navigation/tabs';

/**
 * Page sizing for the tab pager. On iOS, pager children get 0 height with flex-only
 * layout, so pages get an explicit height: the measured content area once known,
 * otherwise window height minus the tab bar.
 */
export function usePageLayout() {
  const [contentAreaHeight, setContentAreaHeight] = useState(null);
  const { width: windowWidth, height: windowHeight } = Dimensions.get('window');
  const isIOS = Platform.OS === 'ios';

  const onContentAreaLayout = useCallback((e) => {
    const { height } = e.nativeEvent.layout;
    if (height > 0) setContentAreaHeight(height);
  }, []);

  const pageHeight = isIOS && contentAreaHeight ? contentAreaHeight : windowHeight - TAB_BAR_HEIGHT;
  const pageStyle = isIOS ? { flex: 1, height: pageHeight, width: windowWidth } : { flex: 1 };

  return {
    windowWidth,
    /** Explicit content height for screens on iOS; undefined on Android (flex layout). */
    contentHeight: isIOS ? pageHeight : undefined,
    pageStyle,
    onContentAreaLayout,
  };
}
