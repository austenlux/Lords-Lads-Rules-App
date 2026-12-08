import React from 'react';
import { View, Text, TextInput, TouchableOpacity, Platform } from 'react-native';
import SearchIcon from '../../assets/icons/search.svg';
import { IOS_HEADER_BAR_HEIGHT } from '../navigation/tabs';

const PLACEHOLDERS = {
  stump: 'Search Stump rules...',
  lordsandlads: 'Search Lords & Lads...',
};

/** Global search header: a search icon that expands into a search bar. */
export default function SearchHeader({
  hidden,
  activeTab,
  showSearch,
  searchQuery,
  onChangeSearchQuery,
  onToggleSearch,
  searchInputRef,
  topInset,
  styles,
  bodyFontStyle,
}) {
  const isIOS = Platform.OS === 'ios';
  return (
    <View
      testID="search-header"
      style={[
        styles.globalSearchHeader,
        hidden && { opacity: 0, pointerEvents: 'none' },
        isIOS && {
          paddingTop: topInset + 10,
          minHeight: topInset + IOS_HEADER_BAR_HEIGHT,
          height: topInset + IOS_HEADER_BAR_HEIGHT,
        },
      ]}
    >
      {!showSearch ? (
        <>
          <View style={styles.spacer} />
          <TouchableOpacity
            testID="search-open"
            accessibilityLabel="Search"
            style={styles.searchIconContainer}
            onPress={onToggleSearch}
          >
            <SearchIcon width={24} height={24} fill="#2196F3" />
          </TouchableOpacity>
        </>
      ) : (
        <View style={styles.searchBarWrapper}>
          <TextInput
            testID="search-input"
            ref={searchInputRef}
            style={[styles.searchInput, bodyFontStyle]}
            placeholder={PLACEHOLDERS[activeTab] || 'Search...'}
            placeholderTextColor="#888"
            value={searchQuery}
            onChangeText={onChangeSearchQuery}
            autoFocus={true}
          />
          <TouchableOpacity
            testID="search-close"
            accessibilityLabel="Close search"
            style={styles.closeIconContainer}
            onPress={onToggleSearch}
          >
            <Text style={styles.closeIcon}>✕</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}
