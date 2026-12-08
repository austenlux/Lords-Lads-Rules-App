import React, { useEffect, useRef } from 'react';
import { View, ScrollView, Platform } from 'react-native';
import PagerView from 'react-native-pager-view';
import { TABS, tabToIndex } from '../navigation/tabs';

/**
 * Swipeable tab pages. Android uses PagerView; iOS uses a paging horizontal ScrollView
 * (PagerView children mis-layout on iOS). Keeps the visible page in sync with activeTab.
 */
export default function TabPager({ activeTab, onTabChange, renderPage, pageStyle, windowWidth }) {
  const isIOS = Platform.OS === 'ios';
  const pagerRef = useRef(null);
  const iosScrollRef = useRef(null);

  useEffect(() => {
    const index = tabToIndex(activeTab);
    if (index < 0) return;
    if (pagerRef.current?.setPage) {
      pagerRef.current.setPage(index);
    }
    if (isIOS && iosScrollRef.current != null) {
      iosScrollRef.current.scrollTo({ x: index * windowWidth, animated: true });
    }
  }, [activeTab, isIOS, windowWidth]);

  if (isIOS) {
    return (
      <ScrollView
        testID="tab-pager"
        ref={iosScrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const index = Math.round(e.nativeEvent.contentOffset.x / windowWidth);
          if (TABS[index]) onTabChange(TABS[index]);
        }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      >
        {TABS.map((tab) => (
          <View key={tab} style={[pageStyle, { width: windowWidth, backgroundColor: 'transparent' }]}>
            {renderPage(tab)}
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <PagerView
      testID="tab-pager"
      ref={pagerRef}
      style={{ flex: 1 }}
      initialPage={tabToIndex(activeTab)}
      onPageSelected={(e) => {
        const tab = TABS[e.nativeEvent.position];
        if (tab) onTabChange(tab);
      }}
    >
      {TABS.map((tab) => (
        <View key={tab} style={pageStyle} collapsable={false}>
          {renderPage(tab)}
        </View>
      ))}
    </PagerView>
  );
}
