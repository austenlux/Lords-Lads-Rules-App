import React from 'react';
import { Linking, Platform } from 'react-native';
import { render, fireEvent, act } from '@testing-library/react-native';
import TabBar from '../src/components/TabBar';
import SearchHeader from '../src/components/SearchHeader';
import PermissionDialog, { getPermissionDialogCopy } from '../src/components/PermissionDialog';
import TabPager from '../src/components/TabPager';
import { TABS, tabToIndex } from '../src/navigation/tabs';

const mockSetPage = jest.fn();
jest.mock('react-native-pager-view', () => {
  const R = require('react');
  const { View } = require('react-native');
  return R.forwardRef((props, ref) => {
    R.useImperativeHandle(ref, () => ({ setPage: mockSetPage }));
    return R.createElement(View, props);
  });
});

const styles = new Proxy({}, { get: () => ({}) });

describe('navigation/tabs', () => {
  it('maps tabs to pager indexes', () => {
    expect(TABS).toEqual(['stump', 'lordsandlads', 'tools', 'more']);
    expect(tabToIndex('tools')).toBe(2);
    expect(tabToIndex('nope')).toBe(-1);
  });
});

describe('TabBar', () => {
  it('renders every tab label and marks the active one selected', () => {
    const { getByText, getByTestId } = render(
      <TabBar activeTab="tools" onSelectTab={jest.fn()} bottomInset={0} styles={styles} />,
    );
    ['Stump', 'L&L', 'Tools', 'More'].forEach((label) => getByText(label));
    expect(getByTestId('tab-tools').props.accessibilityState).toEqual({ selected: true });
    expect(getByTestId('tab-stump').props.accessibilityState).toEqual({ selected: false });
  });

  it('reports the pressed tab', () => {
    const onSelectTab = jest.fn();
    const { getByTestId } = render(
      <TabBar activeTab="stump" onSelectTab={onSelectTab} bottomInset={0} styles={styles} />,
    );
    fireEvent.press(getByTestId('tab-more'));
    expect(onSelectTab).toHaveBeenCalledWith('more');
  });

  it('adds the bottom inset to the bar height', () => {
    const { getByTestId } = render(
      <TabBar activeTab="stump" onSelectTab={jest.fn()} bottomInset={12} styles={styles} />,
    );
    const flat = Object.assign({}, ...[].concat(getByTestId('tab-bar').props.style).filter(Boolean));
    expect(flat.height).toBe(68 + 12);
    expect(flat.paddingBottom).toBe(12);
  });
});

describe('SearchHeader', () => {
  const baseProps = {
    hidden: false,
    activeTab: 'stump',
    showSearch: false,
    searchQuery: '',
    onChangeSearchQuery: jest.fn(),
    onToggleSearch: jest.fn(),
    searchInputRef: { current: null },
    topInset: 0,
    styles,
  };

  it('shows the search icon when collapsed and toggles on press', () => {
    const onToggleSearch = jest.fn();
    const { getByTestId, queryByTestId } = render(<SearchHeader {...baseProps} onToggleSearch={onToggleSearch} />);
    expect(queryByTestId('search-input')).toBeNull();
    fireEvent.press(getByTestId('search-open'));
    expect(onToggleSearch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['stump', 'Search Stump rules...'],
    ['lordsandlads', 'Search Lords & Lads...'],
    ['tools', 'Search...'],
  ])('uses the right placeholder on the %s tab', (activeTab, placeholder) => {
    const { getByTestId } = render(<SearchHeader {...baseProps} activeTab={activeTab} showSearch />);
    expect(getByTestId('search-input').props.placeholder).toBe(placeholder);
  });

  it('forwards typed text and closes via the ✕ button', () => {
    const onChangeSearchQuery = jest.fn();
    const onToggleSearch = jest.fn();
    const { getByTestId } = render(
      <SearchHeader {...baseProps} showSearch onChangeSearchQuery={onChangeSearchQuery} onToggleSearch={onToggleSearch} />,
    );
    fireEvent.changeText(getByTestId('search-input'), 'nails');
    expect(onChangeSearchQuery).toHaveBeenCalledWith('nails');
    fireEvent.press(getByTestId('search-close'));
    expect(onToggleSearch).toHaveBeenCalledTimes(1);
  });

  it('is transparent and non-interactive when hidden', () => {
    const { getByTestId } = render(<SearchHeader {...baseProps} hidden />);
    const flat = Object.assign({}, ...[].concat(getByTestId('search-header').props.style).filter(Boolean));
    expect(flat.opacity).toBe(0);
    expect(flat.pointerEvents).toBe('none');
  });
});

describe('PermissionDialog', () => {
  it('builds copy for each error state', () => {
    expect(getPermissionDialogCopy(null)).toMatchObject({
      title: 'Microphone Access Required',
      settingsLabel: 'Open Settings',
    });
    expect(getPermissionDialogCopy({ code: 'siri_disabled', message: 'x' })).toMatchObject({
      title: 'Speech Recognition Required',
      settingsLabel: 'Open Siri Settings',
    });
    expect(getPermissionDialogCopy({ code: 'other', message: 'Speech denied.' })).toMatchObject({
      title: 'Speech Recognition Required',
      body: 'Speech denied.',
      settingsLabel: 'Open Settings',
    });
  });

  it('dismisses on Dismiss', () => {
    const onDismiss = jest.fn();
    const { getByTestId } = render(<PermissionDialog accent="#BB86FC" onDismiss={onDismiss} />);
    fireEvent.press(getByTestId('permission-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses and opens settings, falling back to the app settings page', async () => {
    const onDismiss = jest.fn();
    const openURL = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('unsupported'));
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { getByTestId } = render(<PermissionDialog accent="#BB86FC" onDismiss={onDismiss} />);
    await act(async () => {
      fireEvent.press(getByTestId('permission-open-settings'));
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('App-prefs:General&path=Keyboard');
    expect(openSettings).toHaveBeenCalledTimes(1);
    openURL.mockRestore();
    openSettings.mockRestore();
  });
});

describe('TabPager', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
    mockSetPage.mockClear();
  });

  it('iOS: renders every page in a paging ScrollView and reports swipes', () => {
    Platform.OS = 'ios';
    const onTabChange = jest.fn();
    const { getByTestId, getByText } = render(
      <TabPager
        activeTab="stump"
        onTabChange={onTabChange}
        renderPage={(tab) => <MockPage tab={tab} />}
        pageStyle={{}}
        windowWidth={400}
      />,
    );
    TABS.forEach((tab) => getByText(`page:${tab}`));
    fireEvent(getByTestId('tab-pager'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 800 } } });
    expect(onTabChange).toHaveBeenCalledWith('tools');
    expect(mockSetPage).not.toHaveBeenCalled();
  });

  it('Android: uses PagerView, starts on the active tab, and syncs page changes', () => {
    Platform.OS = 'android';
    const onTabChange = jest.fn();
    const props = { onTabChange, renderPage: (tab) => <MockPage tab={tab} />, pageStyle: {}, windowWidth: 400 };
    const { getByTestId, rerender } = render(<TabPager {...props} activeTab="lordsandlads" />);

    expect(getByTestId('tab-pager').props.initialPage).toBe(1);
    fireEvent(getByTestId('tab-pager'), 'pageSelected', { nativeEvent: { position: 3 } });
    expect(onTabChange).toHaveBeenCalledWith('more');

    rerender(<TabPager {...props} activeTab="tools" />);
    expect(mockSetPage).toHaveBeenLastCalledWith(2);
  });
});

function MockPage({ tab }) {
  const { Text } = require('react-native');
  return <Text>{`page:${tab}`}</Text>;
}
