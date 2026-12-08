import React from 'react';
import { render, fireEvent, act, screen } from '@testing-library/react-native';

jest.mock('react-native-pager-view', () => {
  const R = require('react');
  const { View } = require('react-native');
  return R.forwardRef((props, ref) => {
    R.useImperativeHandle(ref, () => ({ setPage: jest.fn() }));
    return R.createElement(View, props);
  });
});

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaView: View,
  };
});

// Screens have their own tests/deps; stub them so this test covers App wiring only.
jest.mock('../src/screens', () => {
  const { Text } = require('react-native');
  return {
    ContentScreen: ({ emptyStateContentLabel, sections, isEmptyState }) => (
      <Text>{`content:${emptyStateContentLabel}:${sections.length}:${isEmptyState ? 'empty' : 'full'}`}</Text>
    ),
    ToolsScreen: () => <Text>tools-screen</Text>,
    MoreScreen: ({ ragIndexReady }) => <Text>{`more-screen:rag=${ragIndexReady}`}</Text>,
  };
});

jest.mock('../src/components/VoiceAssistantModal', () => () => null);
jest.mock('../src/components/VoiceAssistantFAB', () => {
  const { TouchableOpacity, Text } = require('react-native');
  return ({ onPress, onStop }) => (
    <>
      <TouchableOpacity testID="fab" onPress={onPress}><Text>fab</Text></TouchableOpacity>
      <TouchableOpacity testID="fab-stop" onPress={onStop}><Text>stop</Text></TouchableOpacity>
    </>
  );
});

const mockAssistant = {};
jest.mock('../src/hooks/useGameAssistant', () => ({ useGameAssistant: () => mockAssistant }));

const mockContent = {};
jest.mock('../src/hooks/useContent', () => ({ useContent: () => mockContent }));

const App = require('../App').default;

function resetMocks({ assistant = {}, content = {} } = {}) {
  Object.keys(mockAssistant).forEach((k) => delete mockAssistant[k]);
  Object.keys(mockContent).forEach((k) => delete mockContent[k]);
  Object.assign(mockAssistant, {
    isSupported: true,
    isListening: false,
    isThinking: false,
    isActive: false,
    askTheRules: jest.fn(),
    stopAssistant: jest.fn(),
    messages: [],
    micPermissionStatus: 'granted',
    requestMicPermission: jest.fn(() => Promise.resolve('granted')),
    speechPermissionError: null,
    clearSpeechPermissionError: jest.fn(),
    cloudLlmStatus: { reachable: null },
    ...assistant,
  });
  Object.assign(mockContent, {
    loading: false,
    content: '# Rules\n\n## Setup\n\nThree nails each.',
    expansionsContent: '',
    stumpContent: '# Stump\n\n## Swing\n\nOne swing.',
    stumpSections: [{ title: 'Swing' }],
    lnlCombinedSections: [{ title: 'Setup' }, { isDivider: true }],
    stumpEmpty: false,
    rulesEmpty: false,
    expansionsEmpty: false,
    searchQuery: '',
    showSearch: false,
    activeTab: 'stump',
    setActiveTab: jest.fn(),
    saveScrollY: () => jest.fn(),
    renderSection: jest.fn(() => null),
    handleSearchQueryChange: jest.fn(),
    toggleSearchBar: jest.fn(),
    searchInputRef: { current: null },
    retryFetchContent: jest.fn(),
    ...content,
  });
}

async function renderApp() {
  const utils = render(<App />);
  await act(async () => {}); // flush ThemeProvider's AsyncStorage reads
  return utils;
}

describe('App', () => {
  beforeEach(() => {
    resetMocks();
  });

  it('renders all four tab pages and the tab bar', async () => {
    await renderApp();
    screen.getByText('content:Stump rules:1:full');
    screen.getByText('content:Lords & Lads rules:2:full');
    screen.getByText('tools-screen');
    screen.getByText('more-screen:rag=true');
    ['Stump', 'L&L', 'Tools', 'More'].forEach((label) => screen.getByText(label));
  });

  it('switches tabs from the tab bar', async () => {
    await renderApp();
    fireEvent.press(screen.getByTestId('tab-tools'));
    expect(mockContent.setActiveTab).toHaveBeenCalledWith('tools');
  });

  it('shows the assistant when on-device AI is supported and the index is ready', async () => {
    await renderApp();
    screen.getByTestId('assistant-overlay');
  });

  it('shows the assistant via cloud even when on-device AI is unsupported', async () => {
    resetMocks({ assistant: { isSupported: false, cloudLlmStatus: { reachable: true } } });
    await renderApp();
    screen.getByTestId('assistant-overlay');
  });

  it('hides the assistant when neither on-device nor cloud AI is available', async () => {
    resetMocks({ assistant: { isSupported: false, cloudLlmStatus: { reachable: false } } });
    await renderApp();
    expect(screen.queryByTestId('assistant-overlay')).toBeNull();
  });

  it('starts a conversation with the current RAG index from the mic button', async () => {
    await renderApp();
    await act(async () => {
      fireEvent.press(screen.getByTestId('fab'));
    });
    expect(mockAssistant.askTheRules).toHaveBeenCalledTimes(1);
    expect(mockAssistant.askTheRules.mock.calls[0][0].rawStump).toContain('One swing.');
  });

  it('shows the permission dialog when mic permission is denied', async () => {
    resetMocks({
      assistant: { micPermissionStatus: 'denied', requestMicPermission: jest.fn(() => Promise.resolve('denied')) },
    });
    await renderApp();
    await act(async () => {
      fireEvent.press(screen.getByTestId('fab'));
    });
    screen.getByText('Microphone Access Required');
    fireEvent.press(screen.getByTestId('permission-dismiss'));
    expect(screen.queryByTestId('permission-dialog')).toBeNull();
  });

  it('shows the speech-recognition dialog when the assistant reports a speech error', async () => {
    resetMocks({ assistant: { speechPermissionError: { code: 'siri_disabled', message: '' } } });
    await renderApp();
    screen.getByText('Open Siri Settings');
  });

  it('hides the search header on non-searchable tabs', async () => {
    resetMocks({ content: { activeTab: 'more' } });
    await renderApp();
    const style = Object.assign({}, ...[].concat(screen.getByTestId('search-header').props.style).filter(Boolean));
    expect(style.opacity).toBe(0);
  });
});
