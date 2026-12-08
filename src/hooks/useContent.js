/**
 * Hook that owns all content/sections state, cache fetch, search, and section navigation.
 * Returns state, refs, handlers, and renderSection for use by App.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getCachedContent,
  fetchRules,
  fetchExpansions as fetchExpansionsFromService,
  fetchStumpRules,
  saveLastFetchDate,
  saveRulesLastSynced,
  saveExpansionsLastSynced,
  saveStumpLastSynced,
  buildExpansionSections,
  parseMarkdownSections,
} from '../services/contentService';
import { CACHE_KEYS } from '../constants';
import { normalizeSearchQuery } from '../utils/searchUtils';
import { logError } from '../services/errorLogger';
import { TitleSection, Section } from '../components';

const EXPAND_SETTINGS_KEYS = {
  RULES: '@lnl_expand_rules_default',
  EXPANSIONS: '@lnl_expand_expansions_default',
};

function findSectionPath(sectionsList, targetTitle, currentPath = []) {
  if (!sectionsList || !targetTitle) return null;
  const normalizeTitle = (t) => (t || '').toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');
  const normalizedTarget = normalizeTitle(targetTitle);
  for (let i = 0; i < sectionsList.length; i++) {
    const section = sectionsList[i];
    if (!section?.title) continue;
    if (section.title === targetTitle || normalizeTitle(section.title) === normalizedTarget) {
      return [...currentPath, i];
    }
    if (section.subsections?.length > 0) {
      const sub = findSectionPath(section.subsections, targetTitle, [...currentPath, i, 'subsections']);
      if (sub) return sub;
    }
  }
  return null;
}

function filterSectionsBySearch(sectionsList, query) {
  const q = normalizeSearchQuery(query);
  if (!q || q.length < 2) return sectionsList;
  const copy = JSON.parse(JSON.stringify(sectionsList));
  const queryLower = q.toLowerCase();

  function process(section) {
    if (!section) return false;
    const titleMatch = section.title?.toLowerCase().includes(queryLower);
    const contentMatch = section.content?.toLowerCase().includes(queryLower);
    let hasSub = false;
    if (section.subsections?.length > 0) {
      section.subsections = section.subsections.filter((s) => process(s));
      hasSub = section.subsections.length > 0;
    }
    if (titleMatch || contentMatch || hasSub) {
      section.isExpanded = true;
      return true;
    }
    return false;
  }

  const filtered = copy.filter((s) => s.isTitle || process(s));
  const hasContent = filtered.some((s) => !s.isTitle);
  return hasContent ? filtered : [];
}

const makeToggle = (setState) => (path) => {
  if (!path) return;
  setState((prev) => {
    if (!prev?.length) return prev;
    const next = JSON.parse(JSON.stringify(prev));
    function toggle(obj, pathParts) {
      if (!obj || !pathParts?.length) return;
      if (pathParts.length === 1) {
        if (obj[pathParts[0]]) obj[pathParts[0]].isExpanded = !obj[pathParts[0]].isExpanded;
        return;
      }
      const [cur, ...rest] = pathParts;
      if (cur === 'subsections' && obj.subsections) toggle(obj.subsections, rest);
      else if (obj[cur]) toggle(obj[cur], rest);
    }
    toggle(next, path.map(String));
    return next;
  });
};

function applyExpandPreference(sections, expandAll) {
  if (!sections || !expandAll) return sections;
  const out = JSON.parse(JSON.stringify(sections));
  const setExpanded = (list) => {
    (list || []).forEach((s) => {
      if (s.hasOwnProperty('isExpanded')) s.isExpanded = true;
      if (s.subsections?.length) setExpanded(s.subsections);
    });
  };
  setExpanded(out);
  return out;
}

export function useContent(styles, markdownStyles) {
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [expansionsContent, setExpansionsContent] = useState('');
  const [expansionSections, setExpansionSections] = useState([]);
  const [originalExpansionSections, setOriginalExpansionSections] = useState([]);
  const [originalSections, setOriginalSections] = useState([]);
  const [sections, setSections] = useState([]);
  const [stumpContent, setStumpContent] = useState('');
  const [stumpSections, setStumpSections] = useState([]);
  const [originalStumpSections, setOriginalStumpSections] = useState([]);
  const [stumpLastSynced, setStumpLastSynced] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [activeTab, setActiveTab] = useState('stump');
  const [lastFetchDate, setLastFetchDate] = useState(null);
  const [rulesLastSynced, setRulesLastSynced] = useState(null);
  const [expansionsLastSynced, setExpansionsLastSynced] = useState(null);
  const [expansionsRateLimited, setExpansionsRateLimited] = useState(false);

  const rulesScrollViewRef = useRef(null);
  const expansionsScrollViewRef = useRef(null);
  const stumpScrollViewRef = useRef(null);
  const scrollYByTab = useRef({ stump: 0, lordsandlads: 0 });
  const prevSearchQueryLen = useRef(0);
  const sectionRefs = useRef({});
  const searchInputRef = useRef(null);

  const stumpEmpty = !stumpSections.length && !loading;

  const lnlCombinedSections = useMemo(() => {
    if (sections.length === 0 && expansionSections.length === 0) return [];
    return [...sections, { isDivider: true }, ...expansionSections];
  }, [sections, expansionSections]);

  const loadCachedContent = async () => {
    try {
      const [expandRules, expandExpansions] = await Promise.all([
        AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.RULES),
        AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.EXPANSIONS),
      ]);
      const expandRulesDefault = expandRules === 'true';
      const expandExpansionsDefault = expandExpansions === 'true';

      const { rulesMarkdown, expansionTexts, lastFetchDate: cachedDate, rulesLastSynced: cachedRules, expansionsLastSynced: cachedExpansions, stumpMarkdown, stumpLastSynced: cachedStump } = await getCachedContent();
      if (cachedDate) setLastFetchDate(cachedDate);
      if (cachedRules) setRulesLastSynced(cachedRules);
      if (cachedExpansions) setExpansionsLastSynced(cachedExpansions);
      if (cachedStump) setStumpLastSynced(cachedStump);
      let hasCachedData = false;
      if (rulesMarkdown) {
        setContent(rulesMarkdown);
        const parsed = parseMarkdownSections(rulesMarkdown);
        setOriginalSections(parsed);
        setSections(applyExpandPreference(parsed, expandRulesDefault));
        hasCachedData = true;
      }
      if (expansionTexts) {
        const allExpansionTexts = JSON.parse(expansionTexts);
        const mainText = allExpansionTexts[0] || '';
        if (mainText.includes('content unavailable')) {
          await AsyncStorage.removeItem(CACHE_KEYS.EXPANSION_TEXTS);
        } else {
          const { mainContent, sections: expSections } = buildExpansionSections(allExpansionTexts);
          setExpansionsContent(mainContent);
          const sectionsCopy = JSON.parse(JSON.stringify(expSections));
          setOriginalExpansionSections(sectionsCopy);
          setExpansionSections(applyExpandPreference(expSections, expandExpansionsDefault));
          hasCachedData = true;
        }
      }
      if (stumpMarkdown) {
        setStumpContent(stumpMarkdown);
        const parsed = parseMarkdownSections(stumpMarkdown);
        setOriginalStumpSections(parsed);
        setStumpSections(parsed);
        hasCachedData = true;
      }
      return hasCachedData;
    } catch (err) {
      console.error('Error loading cached content:', err);
      logError('Cache Load', err, { phase: 'loadCachedContent' });
      return false;
    }
  };

  const fetchReadme = async () => {
    const result = await fetchRules();
    if (!result.success || !result.rulesText) return false;
    setContent(result.rulesText);
    setOriginalSections(result.sections);
    const expandRules = await AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.RULES);
    setSections(applyExpandPreference(result.sections, expandRules === 'true'));
    return true;
  };

  const fetchStump = async () => {
    const result = await fetchStumpRules();
    if (!result.success || !result.rulesText) return false;
    setStumpContent(result.rulesText);
    setOriginalStumpSections(result.sections);
    setStumpSections(result.sections);
    return true;
  };

  // Only uses state setters and module functions, so it's stable across renders.
  const fetchExpansions = useCallback(async () => {
    const result = await fetchExpansionsFromService();
    if (!result.success || result.sections == null) {
      if (result.rateLimited) setExpansionsRateLimited(true);
      return false;
    }
    setExpansionsRateLimited(false);
    setExpansionsContent(result.mainContent);
    const sectionsCopy = JSON.parse(JSON.stringify(result.sections));
    setOriginalExpansionSections(sectionsCopy);
    const expandExpansions = await AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.EXPANSIONS);
    setExpansionSections(applyExpandPreference(result.sections, expandExpansions === 'true'));
    return true;
  }, []);

  /** Refetch all content (e.g. from empty-state Retry or manual Refresh).
   *  Returns true if at least one fetch succeeded, false if all failed. */
  const retryFetchContent = async () => {
    const [rulesOk, expansionsOk, stumpOk] = await Promise.all([fetchReadme(), fetchExpansions(), fetchStump()]);
    const now = new Date().toLocaleString();
    if (rulesOk) {
      setRulesLastSynced(now);
      await saveRulesLastSynced(now);
    }
    if (expansionsOk) {
      setExpansionsLastSynced(now);
      await saveExpansionsLastSynced(now);
    }
    if (stumpOk) {
      setStumpLastSynced(now);
      await saveStumpLastSynced(now);
    }
    if (rulesOk || expansionsOk || stumpOk) {
      setLastFetchDate(now);
      await saveLastFetchDate(now);
    }
    return rulesOk || expansionsOk || stumpOk;
  };

  useEffect(() => {
    if (originalExpansionSections.length === 0 || (searchQuery && searchQuery.length >= 2)) return;
    const apply = async () => {
      const expand = await AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.EXPANSIONS);
      setExpansionSections(applyExpandPreference(JSON.parse(JSON.stringify(originalExpansionSections)), expand === 'true'));
    };
    apply();
    // Intentionally keyed to the expansions first loading/reloading only — re-running on
    // every search change would reset the user's manual expand/collapse state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalExpansionSections.length]);

  useEffect(() => {
    if (!showSearch) return;
    const raf = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [showSearch]);

  // When search is cleared (user tapped X), restore all tabs to full content (with expand preference).
  useEffect(() => {
    const queryLen = searchQuery?.length ?? 0;
    const hadSearch = prevSearchQueryLen.current >= 2;
    prevSearchQueryLen.current = queryLen;
    if (!hadSearch || queryLen >= 2) return;
    const apply = async () => {
      const [expandRules, expandExpansions] = await Promise.all([
        AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.RULES),
        AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.EXPANSIONS),
      ]);
      if (originalSections.length > 0) {
        setSections(applyExpandPreference(JSON.parse(JSON.stringify(originalSections)), expandRules === 'true'));
      }
      if (originalExpansionSections.length > 0) {
        setExpansionSections(applyExpandPreference(JSON.parse(JSON.stringify(originalExpansionSections)), expandExpansions === 'true'));
      }
      if (originalStumpSections.length > 0) {
        setStumpSections(JSON.parse(JSON.stringify(originalStumpSections)));
      }
    };
    apply();
    // Intentionally keyed to searchQuery only: this restores content on the transition
    // from an active search (>= 2 chars) to a cleared one, tracked via prevSearchQueryLen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  useEffect(() => {
    if (searchQuery && searchQuery.length >= 2) {
      if (activeTab === 'stump' && originalStumpSections.length > 0) {
        setStumpSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalStumpSections)), searchQuery));
      } else if (activeTab === 'lordsandlads') {
        if (originalSections.length > 0) {
          setSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalSections)), searchQuery));
        }
        if (originalExpansionSections.length > 0) {
          setExpansionSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalExpansionSections)), searchQuery));
        }
      }
    }
  }, [activeTab, searchQuery, originalSections, originalExpansionSections, originalStumpSections]);

  // Only backfill originalExpansionSections when still empty (e.g. after first load).
  // Do not overwrite with expansionSections when they differ, or we'd replace the full
  // original with a filtered list when user clears search while on another tab.
  useEffect(() => {
    if (originalExpansionSections.length === 0 && expansionSections.length > 0 && (!searchQuery || searchQuery.length < 2)) {
      setOriginalExpansionSections(JSON.parse(JSON.stringify(expansionSections)));
    }
  }, [expansionSections, searchQuery, originalExpansionSections.length]);

  useEffect(() => {
    if (activeTab !== 'lordsandlads') return;
    if (expansionSections.length === 0 && (!searchQuery || searchQuery.length < 2)) {
      if (originalExpansionSections.length > 0) {
        (async () => {
          const expand = await AsyncStorage.getItem(EXPAND_SETTINGS_KEYS.EXPANSIONS);
          setExpansionSections(applyExpandPreference(JSON.parse(JSON.stringify(originalExpansionSections)), expand === 'true'));
        })();
      } else {
        fetchExpansions();
      }
    }
  }, [activeTab, expansionSections.length, originalExpansionSections, searchQuery, fetchExpansions]);

  useEffect(() => {
    const init = async () => {
      const hasCachedData = await loadCachedContent();
      if (hasCachedData) setLoading(false);
      const [rulesOk, expansionsOk, stumpOk] = await Promise.all([fetchReadme(), fetchExpansions(), fetchStump()]);
      const now = new Date().toLocaleString();
      if (rulesOk) {
        setRulesLastSynced(now);
        await saveRulesLastSynced(now);
      }
      if (expansionsOk) {
        setExpansionsLastSynced(now);
        await saveExpansionsLastSynced(now);
      }
      if (stumpOk) {
        setStumpLastSynced(now);
        await saveStumpLastSynced(now);
      }
      if (rulesOk || expansionsOk || stumpOk) {
        setLastFetchDate(now);
        await saveLastFetchDate(now);
      }
      setLoading(false);
    };
    init();
  }, [fetchExpansions]); // fetchExpansions is stable, so this still runs once on mount

  const collapseAllAndExpandSection = useCallback((sectionTitle) => {
    if (!sectionTitle || !sections?.length) return;
    let path = findSectionPath(sections, sectionTitle);
    if (!path) {
      const variations = [
        sectionTitle,
        sectionTitle.replace('---', ' - '),
        `${sectionTitle.toUpperCase()} - ${sectionTitle}`,
        sectionTitle.replace(/^([iv]+)---/i, '$1 - '),
      ];
      for (const v of variations) {
        path = findSectionPath(sections, v);
        if (path) break;
      }
    }
    if (!path) return;

    let actualTitle = null;
    let current = sections;
    for (let i = 0; i < path.length; i++) {
      const part = path[i];
      if (part === 'subsections') continue;
      if (current[part]) {
        actualTitle = current[part].title;
        if (i < path.length - 1 && current[part].subsections) current = current[part].subsections;
      }
    }

    setSections((prev) => {
      if (!prev?.length) return prev;
      const next = JSON.parse(JSON.stringify(prev));
      function collapseAll(list) {
        list?.forEach((s) => {
          if (!s?.isTitle) {
            s.isExpanded = false;
            if (s.subsections) collapseAll(s.subsections);
          }
        });
      }
      collapseAll(next);
      let cur = next;
      for (let i = 0; i < path.length; i++) {
        if (path[i] === 'subsections') continue;
        if (cur?.[path[i]]) {
          cur[path[i]].isExpanded = true;
          if (i < path.length - 1 && cur[path[i]].subsections) cur = cur[path[i]].subsections;
        }
      }
      return next;
    });

    const scrollRef = activeTab === 'stump' ? stumpScrollViewRef : rulesScrollViewRef;
    setTimeout(() => {
      if (!actualTitle) return;
      const ref = sectionRefs.current[actualTitle];
      if (ref && scrollRef.current) {
        ref.measureLayout(scrollRef.current, (x, y) => {
          scrollRef.current?.scrollTo({ y: y - 20, animated: true });
        }, () => {});
      }
    }, 100);
  }, [sections, activeTab, rulesScrollViewRef, stumpScrollViewRef]);

  // State setters from useState are stable references — empty deps is correct.
  const toggleSection = useMemo(() => makeToggle(setSections), []);
  const toggleExpansionSection = useMemo(() => makeToggle(setExpansionSections), []);
  const toggleStumpSection = useMemo(() => makeToggle(setStumpSections), []);

  const handleSearchQueryChange = useCallback((newQuery) => {
    setSearchQuery(newQuery);
    const normalized = normalizeSearchQuery(newQuery);
    if (normalized.length >= 2) {
      if (activeTab === 'stump') {
        setStumpSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalStumpSections)), normalized));
      } else if (activeTab === 'lordsandlads') {
        setSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalSections)), normalized));
        setExpansionSections(filterSectionsBySearch(JSON.parse(JSON.stringify(originalExpansionSections)), normalized));
      }
    } else if (searchQuery && normalizeSearchQuery(searchQuery).length >= 2) {
      if (activeTab === 'stump') setStumpSections(JSON.parse(JSON.stringify(originalStumpSections)));
      else if (activeTab === 'lordsandlads') {
        setSections(JSON.parse(JSON.stringify(originalSections)));
        setExpansionSections(JSON.parse(JSON.stringify(originalExpansionSections)));
      }
    }
  }, [searchQuery, activeTab, originalSections, originalExpansionSections, originalStumpSections]);

  const toggleSearchBar = useCallback(() => {
    if (showSearch && searchQuery?.length >= 2) {
      setSearchQuery('');
      if (activeTab === 'stump') {
        setStumpSections(JSON.parse(JSON.stringify(originalStumpSections)));
      } else if (activeTab === 'lordsandlads') {
        setSections(JSON.parse(JSON.stringify(originalSections)));
        if (originalExpansionSections.length > 0) {
          setExpansionSections(JSON.parse(JSON.stringify(originalExpansionSections)));
        } else {
          fetchExpansions();
        }
      }
    }
    setShowSearch((s) => !s);
  }, [showSearch, searchQuery, activeTab, originalSections, originalExpansionSections, originalStumpSections, fetchExpansions]);

  const getToggleForTab = useCallback((overrideToggle) => {
    if (overrideToggle) return overrideToggle;
    if (activeTab === 'stump') return toggleStumpSection;
    return toggleSection;
  }, [activeTab, toggleStumpSection, toggleSection]);

  const renderSection = useCallback((section, index, parentPath = [], overrideToggle) => {
    const path = [...parentPath, index];
    if (section.isTitle) {
      return (
        <TitleSection
          key={index}
          title={section.title}
          content={section.content}
          searchQuery={searchQuery}
          onNavigate={collapseAllAndExpandSection}
          styles={styles}
          markdownStyles={markdownStyles}
        />
      );
    }
    return (
      <View
        key={index}
        ref={(ref) => {
          if (ref) sectionRefs.current[section.title] = ref;
        }}
      >
        <Section
          {...section}
          path={path}
          onPress={getToggleForTab(overrideToggle)}
          onNavigate={collapseAllAndExpandSection}
          sectionRefs={sectionRefs.current}
          searchQuery={searchQuery}
          styles={styles}
          markdownStyles={markdownStyles}
        />
      </View>
    );
  }, [searchQuery, styles, markdownStyles, getToggleForTab, collapseAllAndExpandSection]);

  const saveScrollY = (tab) => (e) => {
    scrollYByTab.current[tab] = e.nativeEvent.contentOffset.y;
  };

  useEffect(() => {
    const y = scrollYByTab.current[activeTab];
    const ref = activeTab === 'stump' ? stumpScrollViewRef : activeTab === 'lordsandlads' ? rulesScrollViewRef : null;
    if (ref?.current != null && typeof y === 'number') {
      const id = requestAnimationFrame(() => {
        ref.current?.scrollTo({ y, animated: false });
      });
      return () => cancelAnimationFrame(id);
    }
  }, [activeTab]);

  return {
    loading,
    content,
    expansionsContent,
    expansionSections,
    originalExpansionSections,
    originalSections,
    sections,
    stumpContent,
    stumpSections,
    stumpEmpty,
    stumpLastSynced,
    lnlCombinedSections,
    searchQuery,
    showSearch,
    activeTab,
    setActiveTab,
    lastFetchDate,
    rulesLastSynced,
    expansionsLastSynced,
    rulesEmpty: originalSections.length === 0,
    expansionsEmpty: originalExpansionSections.length === 0,
    expansionsRateLimited,
    retryFetchContent,
    scrollViewRef: activeTab === 'stump' ? stumpScrollViewRef : rulesScrollViewRef,
    rulesScrollViewRef,
    expansionsScrollViewRef,
    stumpScrollViewRef,
    saveScrollY,
    sectionRefs,
    searchInputRef,
    fetchExpansions,
    filterSectionsBySearch,
    toggleExpansionSection,
    handleSearchQueryChange,
    toggleSearchBar,
    renderSection,
  };
}
