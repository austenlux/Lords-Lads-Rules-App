import React, { useCallback, useMemo } from 'react';
import { View, StatusBar, Platform } from 'react-native';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { createStyles, createMarkdownStyles } from './src/styles';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { useAppStartup } from './src/hooks/useAppStartup';
import { useContent } from './src/hooks/useContent';
import { useGameAssistant } from './src/hooks/useGameAssistant';
import { useRagIndex } from './src/hooks/useRagIndex';
import { useConversationLoop } from './src/hooks/useConversationLoop';
import { usePageLayout } from './src/hooks/usePageLayout';
import { ContentScreen, MoreScreen, ToolsScreen } from './src/screens';
import {
  AssistantOverlay,
  BackgroundLogo,
  ExpansionDivider,
  PermissionDialog,
  SearchHeader,
  TabBar,
  TabPager,
} from './src/components';
import {
  IOS_HEADER_BAR_HEIGHT,
  SEARCHABLE_TABS,
  TAB_BAR_BOTTOM_INSET_MAX,
  TAB_BAR_HEIGHT,
} from './src/navigation/tabs';

const isIOS = Platform.OS === 'ios';

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

function AppContent() {
  useAppStartup();

  const { accent, accentGlow, titleFontStyle, bodyFontStyle } = useTheme();
  const styles = useMemo(() => createStyles(accent, accentGlow), [accent, accentGlow]);
  const markdownStyles = useMemo(
    () => createMarkdownStyles(accent, titleFontStyle, bodyFontStyle),
    [accent, titleFontStyle, bodyFontStyle],
  );

  const insets = useSafeAreaInsets();
  const tabBarBottomInset = Math.min(insets.bottom, TAB_BAR_BOTTOM_INSET_MAX);
  const { windowWidth, contentHeight, pageStyle, onContentAreaLayout } = usePageLayout();

  const assistant = useGameAssistant();
  const content = useContent(styles, markdownStyles);
  const { activeTab, setActiveTab, renderSection } = content;

  const { ragIndexRef, ragIndexReady, ragChunkCount } = useRagIndex(
    content.content,
    content.expansionsContent,
    content.stumpContent,
  );

  const conversation = useConversationLoop({
    askTheRules: assistant.askTheRules,
    stopAssistant: assistant.stopAssistant,
    isThinking: assistant.isThinking,
    isListening: assistant.isListening,
    micPermissionStatus: assistant.micPermissionStatus,
    requestMicPermission: assistant.requestMicPermission,
    clearSpeechPermissionError: assistant.clearSpeechPermissionError,
    ragIndexRef,
  });

  const lnlRenderSection = useCallback((section, index, parentPath, overrideToggle) => {
    if (section.isDivider) return <ExpansionDivider key={`divider-${index}`} />;
    return renderSection(section, index, parentPath, overrideToggle);
  }, [renderSection]);

  const allContentEmpty = content.stumpEmpty && content.rulesEmpty && content.expansionsEmpty;
  const pageProps = {
    styles,
    contentHeight,
    contentPaddingTop: isIOS ? insets.top + IOS_HEADER_BAR_HEIGHT : undefined,
  };

  const renderPage = (tab) => {
    switch (tab) {
      case 'stump':
        return (
          <ContentScreen
            key="stump"
            {...pageProps}
            sections={content.stumpSections}
            searchQuery={content.searchQuery}
            renderSection={renderSection}
            scrollViewRef={content.stumpScrollViewRef}
            onScroll={content.saveScrollY('stump')}
            isEmptyState={content.stumpEmpty}
            isLoading={content.loading}
            onRetry={content.retryFetchContent}
            emptyStateContentLabel="Stump rules"
          />
        );
      case 'lordsandlads':
        return (
          <ContentScreen
            key="lordsandlads"
            {...pageProps}
            sections={content.lnlCombinedSections}
            searchQuery={content.searchQuery}
            renderSection={lnlRenderSection}
            scrollViewRef={content.rulesScrollViewRef}
            onScroll={content.saveScrollY('lordsandlads')}
            isEmptyState={content.rulesEmpty && content.expansionsEmpty}
            isLoading={content.loading}
            rateLimited={content.expansionsRateLimited}
            onRetry={content.retryFetchContent}
            emptyStateContentLabel="Lords & Lads rules"
          />
        );
      case 'tools':
        return <ToolsScreen key="tools" {...pageProps} />;
      default:
        return (
          <MoreScreen
            key="more"
            {...pageProps}
            lastFetchDate={content.lastFetchDate}
            rulesLastSynced={content.rulesLastSynced}
            expansionsLastSynced={content.expansionsLastSynced}
            stumpLastSynced={content.stumpLastSynced}
            isVoiceAssistantSupported={assistant.isSupported}
            availableVoices={assistant.availableVoices}
            selectedVoiceId={assistant.selectedVoiceId}
            onVoiceSelect={assistant.previewVoice}
            modelStatus={assistant.modelStatus}
            micPermissionStatus={assistant.micPermissionStatus}
            speechPermissionStatus={assistant.speechPermissionStatus}
            onRetryModelSetup={assistant.retryModelSetup}
            modelDebugInfo={assistant.modelDebugInfo}
            ragIndexReady={ragIndexReady}
            ragChunkCount={ragChunkCount}
            cloudLlmStatus={assistant.cloudLlmStatus}
            geminiUsageStats={assistant.geminiUsageStats}
            onRefreshContent={content.retryFetchContent}
          />
        );
    }
  };

  const screens = (
    <>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent={true} />
      <View style={styles.mainContainer} onLayout={onContentAreaLayout}>
        <SearchHeader
          hidden={!SEARCHABLE_TABS.includes(activeTab) || allContentEmpty}
          activeTab={activeTab}
          showSearch={content.showSearch}
          searchQuery={content.searchQuery}
          onChangeSearchQuery={content.handleSearchQueryChange}
          onToggleSearch={content.toggleSearchBar}
          searchInputRef={content.searchInputRef}
          topInset={insets.top}
          styles={styles}
          bodyFontStyle={bodyFontStyle}
        />
        <TabPager
          activeTab={activeTab}
          onTabChange={setActiveTab}
          renderPage={renderPage}
          pageStyle={pageStyle}
          windowWidth={windowWidth}
        />
      </View>
      <TabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        bottomInset={tabBarBottomInset}
        styles={styles}
        bodyFontStyle={bodyFontStyle}
      />
    </>
  );

  const showAssistant = (assistant.isSupported && ragIndexReady) || assistant.cloudLlmStatus.reachable === true;
  const showPermissionDialog = conversation.showMicDialog || !!assistant.speechPermissionError;

  return (
    <View style={{ flex: 1, backgroundColor: isIOS ? 'transparent' : '#121212' }}>
      <BackgroundLogo />
      <StatusBar
        barStyle="light-content"
        backgroundColor={isIOS ? 'transparent' : '#121212'}
        translucent={isIOS || undefined}
      />
      <View style={{ flex: 1 }}>
        {isIOS ? (
          <SafeAreaView style={[styles.safeArea, { backgroundColor: 'transparent' }]} edges={['left', 'right', 'bottom']}>
            {screens}
          </SafeAreaView>
        ) : (
          <View style={[styles.safeArea, { backgroundColor: 'transparent' }]}>{screens}</View>
        )}
      </View>

      {showAssistant && (
        <AssistantOverlay
          messages={assistant.messages}
          isConvoOpen={conversation.isConvoOpen}
          isListening={assistant.isListening}
          isThinking={assistant.isThinking}
          isActive={assistant.isActive}
          bottomOffset={TAB_BAR_HEIGHT + tabBarBottomInset + 16}
          onStart={conversation.startConversation}
          onStop={conversation.stopConversation}
        />
      )}

      {showPermissionDialog && (
        <PermissionDialog
          speechPermissionError={assistant.speechPermissionError}
          accent={accent}
          titleFontStyle={titleFontStyle}
          bodyFontStyle={bodyFontStyle}
          onDismiss={conversation.dismissPermissionDialog}
        />
      )}
    </View>
  );
}
