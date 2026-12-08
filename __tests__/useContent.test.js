import { renderHook, act, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CACHE_KEYS } from '../src/constants';

// Section components pull in markdown/SVG/theme deps that are irrelevant here.
jest.mock('../src/components', () => ({
  TitleSection: () => null,
  Section: () => null,
}));

// Keep the real parsing + cache helpers; stub only the network fetchers.
jest.mock('../src/services/contentService', () => ({
  ...jest.requireActual('../src/services/contentService'),
  fetchRules: jest.fn(),
  fetchExpansions: jest.fn(),
  fetchStumpRules: jest.fn(),
}));

const {
  fetchRules,
  fetchExpansions,
  fetchStumpRules,
  parseMarkdownSections,
  buildExpansionSections,
} = require('../src/services/contentService');
const { useContent } = require('../src/hooks/useContent');

const EXPAND_RULES_KEY = '@lnl_expand_rules_default';

const RULES_MD = [
  '# Lords and Lads',
  'A game about nails.',
  '# I - Setup',
  'Gather nails.',
  '## I.A - Stump',
  'Find a stump.',
  '# II - Play',
  'Flip the coin.',
].join('\n');

const STUMP_MD = '# Stump\nStump intro\n# Rules\nHit the nail.\n# Scoring\nFewest hits wins.';

const EXPANSION_TEXTS = ['# Expansions\n\nOptional packs.', '# Alpha\n## Alpha Setup\nAlpha text'];

const titles = (list) => list.map((s) => s.title);

function mockNetworkSuccess() {
  fetchRules.mockImplementation(async () => ({
    success: true,
    rulesText: RULES_MD,
    sections: parseMarkdownSections(RULES_MD),
  }));
  fetchStumpRules.mockImplementation(async () => ({
    success: true,
    rulesText: STUMP_MD,
    sections: parseMarkdownSections(STUMP_MD),
  }));
  fetchExpansions.mockImplementation(async () => ({
    success: true,
    ...buildExpansionSections(EXPANSION_TEXTS),
    allExpansionTexts: EXPANSION_TEXTS,
  }));
}

function mockNetworkOffline() {
  fetchRules.mockResolvedValue({ success: false });
  fetchStumpRules.mockResolvedValue({ success: false });
  fetchExpansions.mockResolvedValue({ success: false });
}

async function seedCache() {
  await AsyncStorage.multiSet([
    [CACHE_KEYS.RULES_MARKDOWN, RULES_MD],
    [CACHE_KEYS.STUMP_MARKDOWN, STUMP_MD],
    [CACHE_KEYS.EXPANSION_TEXTS, JSON.stringify(EXPANSION_TEXTS)],
    [CACHE_KEYS.LAST_FETCH_DATE, 'cached-date'],
    [CACHE_KEYS.RULES_LAST_SYNCED, 'cached-rules-date'],
  ]);
}

/** Flush pending promise chains (AsyncStorage mock + effects) inside act. */
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setImmediate(resolve));
  });
}

async function renderLoaded() {
  const hook = renderHook(() => useContent({}, {}));
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  await flush();
  return hook;
}

let consoleErrorSpy;

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe('useContent loading', () => {
  it('starts in a loading state on the Stump tab', async () => {
    mockNetworkSuccess();
    const { result } = renderHook(() => useContent({}, {}));

    expect(result.current.loading).toBe(true);
    expect(result.current.activeTab).toBe('stump');
    expect(result.current.sections).toEqual([]);
    expect(result.current.searchQuery).toBe('');
    expect(result.current.stumpEmpty).toBe(false);

    await waitFor(() => expect(result.current.loading).toBe(false));
    await flush();
  });

  it('loads, parses, and timestamps content from the network when there is no cache', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    expect(fetchRules).toHaveBeenCalledTimes(1);
    expect(fetchStumpRules).toHaveBeenCalledTimes(1);
    expect(fetchExpansions).toHaveBeenCalledTimes(1);

    expect(result.current.content).toBe(RULES_MD);
    expect(titles(result.current.sections)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Rules', 'Scoring']);
    expect(titles(result.current.expansionSections)).toEqual(['Expansions', 'Alpha']);
    expect(result.current.lnlCombinedSections).toEqual([
      ...result.current.sections,
      { isDivider: true },
      ...result.current.expansionSections,
    ]);
    expect(result.current.rulesEmpty).toBe(false);
    expect(result.current.expansionsEmpty).toBe(false);
    expect(result.current.stumpEmpty).toBe(false);

    const { lastFetchDate } = result.current;
    expect(typeof lastFetchDate).toBe('string');
    expect(result.current.rulesLastSynced).toBe(lastFetchDate);
    expect(result.current.stumpLastSynced).toBe(lastFetchDate);
    expect(result.current.expansionsLastSynced).toBe(lastFetchDate);
    expect(await AsyncStorage.getItem(CACHE_KEYS.LAST_FETCH_DATE)).toBe(lastFetchDate);
  });

  it('shows cached content before the network responds', async () => {
    await seedCache();
    const pending = [];
    const hang = () => new Promise((resolve) => pending.push(resolve));
    fetchRules.mockImplementation(hang);
    fetchStumpRules.mockImplementation(hang);
    fetchExpansions.mockImplementation(hang);

    const { result } = renderHook(() => useContent({}, {}));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(titles(result.current.sections)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Rules', 'Scoring']);
    expect(titles(result.current.expansionSections)).toEqual(['Expansions', 'Alpha']);
    expect(result.current.lastFetchDate).toBe('cached-date');

    await act(async () => {
      pending.forEach((resolve) => resolve({ success: false }));
    });
    await flush();
  });

  it('falls back to cached content when offline and keeps the old sync dates', async () => {
    await seedCache();
    mockNetworkOffline();
    const { result } = await renderLoaded();

    expect(titles(result.current.sections)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);
    expect(result.current.stumpContent).toBe(STUMP_MD);
    expect(result.current.expansionsContent).toBe(EXPANSION_TEXTS.join('\n\n---\n\n'));
    expect(result.current.lastFetchDate).toBe('cached-date');
    expect(result.current.rulesLastSynced).toBe('cached-rules-date');
    expect(await AsyncStorage.getItem(CACHE_KEYS.LAST_FETCH_DATE)).toBe('cached-date');
    expect(result.current.rulesEmpty).toBe(false);
  });

  it('reports empty state when offline with no cache', async () => {
    mockNetworkOffline();
    const { result } = await renderLoaded();

    expect(result.current.rulesEmpty).toBe(true);
    expect(result.current.expansionsEmpty).toBe(true);
    expect(result.current.stumpEmpty).toBe(true);
    expect(result.current.lnlCombinedSections).toEqual([]);
    expect(result.current.lastFetchDate).toBeNull();
    expect(await AsyncStorage.getItem(CACHE_KEYS.LAST_FETCH_DATE)).toBeNull();
  });

  it('flags GitHub rate limiting for expansions', async () => {
    mockNetworkSuccess();
    fetchExpansions.mockResolvedValue({ success: false, rateLimited: true });
    const { result } = await renderLoaded();

    expect(result.current.expansionsRateLimited).toBe(true);
    expect(result.current.rulesEmpty).toBe(false);
  });

  it('applies the expand-all preference to rules sections', async () => {
    await AsyncStorage.setItem(EXPAND_RULES_KEY, 'true');
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    const [title, setup, play] = result.current.sections;
    expect(title).not.toHaveProperty('isExpanded');
    expect(setup.isExpanded).toBe(true);
    expect(setup.subsections[0].isExpanded).toBe(true);
    expect(play.isExpanded).toBe(true);
    // Stump has no expand preference.
    expect(result.current.stumpSections[1].isExpanded).toBe(false);
  });

  it('discards a cached expansions payload marked "content unavailable"', async () => {
    await AsyncStorage.setItem(
      CACHE_KEYS.EXPANSION_TEXTS,
      JSON.stringify(['# Expansions\n\ncontent unavailable']),
    );
    mockNetworkOffline();
    const { result } = await renderLoaded();

    expect(await AsyncStorage.getItem(CACHE_KEYS.EXPANSION_TEXTS)).toBeNull();
    expect(result.current.expansionsEmpty).toBe(true);
  });

  it('logs a corrupt cache entry and still finishes loading', async () => {
    await AsyncStorage.setItem(CACHE_KEYS.EXPANSION_TEXTS, '{not json');
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    expect(consoleErrorSpy).toHaveBeenCalledWith('Error loading cached content:', expect.any(SyntaxError));
    expect(titles(result.current.expansionSections)).toEqual(['Expansions', 'Alpha']);
  });

  it('retryFetchContent reports whether any fetch succeeded', async () => {
    mockNetworkOffline();
    const { result } = await renderLoaded();

    let ok;
    await act(async () => {
      ok = await result.current.retryFetchContent();
    });
    expect(ok).toBe(false);
    expect(result.current.lastFetchDate).toBeNull();

    fetchStumpRules.mockResolvedValue({
      success: true,
      rulesText: STUMP_MD,
      sections: parseMarkdownSections(STUMP_MD),
    });
    await act(async () => {
      ok = await result.current.retryFetchContent();
    });
    await flush();
    expect(ok).toBe(true);
    expect(result.current.stumpLastSynced).toEqual(expect.any(String));
    expect(result.current.rulesLastSynced).toBeNull();
    expect(result.current.lastFetchDate).toBe(result.current.stumpLastSynced);
  });
});

describe('useContent search', () => {
  it('filters the Stump tab and restores it when the query is cleared', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    act(() => result.current.handleSearchQueryChange('fewest'));
    await flush();

    expect(result.current.searchQuery).toBe('fewest');
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Scoring']);
    expect(result.current.stumpSections[1].isExpanded).toBe(true);
    // Other tabs are not filtered while searching on Stump.
    expect(titles(result.current.sections)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);

    act(() => result.current.handleSearchQueryChange(''));
    await flush();

    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Rules', 'Scoring']);
    expect(result.current.stumpSections[2].isExpanded).toBe(false);
  });

  it('filters rules and expansions together on the Lords and Lads tab', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    act(() => result.current.setActiveTab('lordsandlads'));
    await flush();
    act(() => result.current.handleSearchQueryChange('  stump '));
    await flush();

    const [title, setup] = result.current.sections;
    expect(titles(result.current.sections)).toEqual(['Lords and Lads', 'I - Setup']);
    expect(title.isTitle).toBe(true);
    expect(setup.isExpanded).toBe(true);
    expect(titles(setup.subsections)).toEqual(['I.A - Stump']);
    expect(setup.subsections[0].isExpanded).toBe(true);
    expect(result.current.expansionSections).toEqual([]);
    // Originals are untouched.
    expect(titles(result.current.originalSections)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);
  });

  it('does not filter for queries shorter than 2 characters', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    act(() => result.current.handleSearchQueryChange(' f '));
    await flush();

    expect(result.current.searchQuery).toBe(' f ');
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Rules', 'Scoring']);
  });

  it('toggleSearchBar opens search, and closing it clears an active query', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    act(() => result.current.toggleSearchBar());
    await flush();
    expect(result.current.showSearch).toBe(true);

    act(() => result.current.handleSearchQueryChange('fewest'));
    await flush();
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Scoring']);

    act(() => result.current.toggleSearchBar());
    await flush();
    expect(result.current.showSearch).toBe(false);
    expect(result.current.searchQuery).toBe('');
    expect(titles(result.current.stumpSections)).toEqual(['Stump', 'Rules', 'Scoring']);
  });

  describe('filterSectionsBySearch', () => {
    const sections = parseMarkdownSections(RULES_MD);

    it('keeps the title section and matching sections, expanding them', async () => {
      mockNetworkOffline();
      const { result } = await renderLoaded();
      const filtered = result.current.filterSectionsBySearch(sections, 'COIN');

      expect(titles(filtered)).toEqual(['Lords and Lads', 'II - Play']);
      expect(filtered[1].isExpanded).toBe(true);
    });

    it('matches section titles as well as content', async () => {
      mockNetworkOffline();
      const { result } = await renderLoaded();
      expect(titles(result.current.filterSectionsBySearch(sections, 'play'))).toEqual([
        'Lords and Lads',
        'II - Play',
      ]);
    });

    it('returns [] when only the title section would remain', async () => {
      mockNetworkOffline();
      const { result } = await renderLoaded();
      expect(result.current.filterSectionsBySearch(sections, 'unicorn')).toEqual([]);
    });

    it('returns the input unchanged for short queries and does not mutate it', async () => {
      mockNetworkOffline();
      const { result } = await renderLoaded();
      const snapshot = JSON.parse(JSON.stringify(sections));

      expect(result.current.filterSectionsBySearch(sections, 'x')).toBe(sections);
      result.current.filterSectionsBySearch(sections, 'stump');
      expect(sections).toEqual(snapshot);
    });
  });
});

describe('useContent section toggling', () => {
  it('toggleExpansionSection flips isExpanded at a nested path', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();

    expect(result.current.expansionSections[1].isExpanded).toBe(false);
    act(() => result.current.toggleExpansionSection([1]));
    expect(result.current.expansionSections[1].isExpanded).toBe(true);

    act(() => result.current.toggleExpansionSection([1, 'subsections', 0]));
    expect(result.current.expansionSections[1].subsections[0].isExpanded).toBe(true);

    act(() => result.current.toggleExpansionSection([1]));
    expect(result.current.expansionSections[1].isExpanded).toBe(false);
  });

  it('ignores a missing path or out-of-range index', async () => {
    mockNetworkSuccess();
    const { result } = await renderLoaded();
    const before = JSON.parse(JSON.stringify(result.current.expansionSections));

    act(() => result.current.toggleExpansionSection(null));
    act(() => result.current.toggleExpansionSection([9]));
    expect(result.current.expansionSections).toEqual(before);
  });
});
