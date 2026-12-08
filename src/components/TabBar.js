import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { TABS, TAB_CONFIG, TAB_BAR_HEIGHT } from '../navigation/tabs';

const ACTIVE_ICON_COLOR = '#121212';
const INACTIVE_ICON_COLOR = '#E1E1E1';

/** Bottom tab bar. */
export default function TabBar({ activeTab, onSelectTab, bottomInset, styles, bodyFontStyle }) {
  return (
    <View
      testID="tab-bar"
      style={[styles.tabBar, { height: TAB_BAR_HEIGHT + bottomInset, paddingBottom: bottomInset }]}
    >
      {TABS.map((tab) => {
        const { Icon, label } = TAB_CONFIG[tab];
        const isActive = activeTab === tab;
        const iconColor = isActive ? ACTIVE_ICON_COLOR : INACTIVE_ICON_COLOR;
        return (
          <TouchableOpacity
            key={tab}
            testID={`tab-${tab}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: isActive }}
            style={[styles.tabButton, isActive && styles.activeTabButton]}
            onPress={() => onSelectTab(tab)}
          >
            <View style={[styles.tabButtonInner, isActive && styles.activeTabButtonInner]}>
              <View style={[styles.tabIconContainer, isActive && styles.activeTabIconContainer]}>
                <Icon width={32} height={32} color={iconColor} fill={iconColor} style={styles.tabIcon} />
              </View>
              <Text style={[styles.tabButtonText, bodyFontStyle, isActive && styles.activeTabButtonText]}>
                {label}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
