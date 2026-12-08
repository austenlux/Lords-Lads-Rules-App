import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  initContentFlags,
  setForceContentFetchFailure,
  buildExpansionSections,
  parseMarkdownSections,
  getCachedContent,
  fetchRules,
  fetchExpansions,
  fetchStumpRules,
  saveLastFetchDate,
  saveRulesLastSynced,
  saveExpansionsLastSynced,
  saveStumpLastSynced,
} from '../src/services/contentService';
import {
  CONTENT_URL,
  EXPANSIONS_URL,
  EXPANSIONS_BASE_URL,
  GITHUB_API_URL,
  STUMP_URL,
  CACHE_KEYS,
} from '../src/constants';
import { getEventLog, clearEventLog } from '../src/services/errorLogger';

// ── Helpers ──────────────────────────────────────────────────────────────────

function textResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: jest.fn(() => Promise.resolve(body)),
    json: jest.fn(() => Promise.resolve(JSON.parse(body))),
  };
}

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: jest.fn(() => Promise.resolve(JSON.stringify(data))),
    json: jest.fn(() => Promise.resolve(data)),
  };
}

/** Route fetch(url) to a response (or Error to reject) by exact URL. */
function routeFetch(routes) {
  global.fetch = jest.fn((url) => {
    if (!(url in routes)) {
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    }
    const r = routes[url];
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  });
}

const expansionUrl = (folder) => `${EXPANSIONS_BASE_URL}/${folder}/README.md`;

const RULES_MD = [
  '# Lords and Lads',
  '',
  'A drinking game about nails.',
  '',
  '* [I - Setup](#i---setup)',
  '* [II - Play](#ii---play)',
  '',
  '# I - Setup',
  'Gather nails.',
  '## I.A - Stump',
  'Find a stump.',
  '### I.A.1 - Size',
  'Big enough.',
  '### I.A.2 - Wood',
  'Hardwood only.',
  '## I.B - Hammer',
  'One hammer per player.',
  '# II - Play',
  'Take turns.',
  '',
].join('\n');

let consoleErrorSpy;

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.clearAllMocks();
  clearEventLog();
  setForceContentFetchFailure(false);
  consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
  jest.useRealTimers();
});

// ── parseMarkdownSections ───────────────────────────────────────────────────

describe('parseMarkdownSections', () => {
  it.each([null, undefined, ''])('returns [] for %p', (input) => {
    expect(parseMarkdownSections(input)).toEqual([]);
  });

  it('builds an h1 > h2 > h3 tree', () => {
    const sections = parseMarkdownSections(RULES_MD);

    expect(sections.map((s) => s.title)).toEqual(['Lords and Lads', 'I - Setup', 'II - Play']);

    const setup = sections[1];
    expect(setup).toMatchObject({ level: 1, isTitle: false, isExpanded: false, content: 'Gather nails.' });
    expect(setup.subsections.map((s) => s.title)).toEqual(['I.A - Stump', 'I.B - Hammer']);

    const stump = setup.subsections[0];
    expect(stump).toMatchObject({ level: 2, isExpanded: false, content: 'Find a stump.' });
    expect(stump.subsections).toEqual([
      { title: 'I.A.1 - Size', level: 3, isExpanded: false, content: 'Big enough.' },
      { title: 'I.A.2 - Wood', level: 3, isExpanded: false, content: 'Hardwood only.' },
    ]);

    expect(setup.subsections[1]).toMatchObject({ content: 'One hammer per player.', subsections: [] });
    expect(sections[2]).toMatchObject({ title: 'II - Play', content: 'Take turns.', subsections: [] });
  });

  it('marks only the first h1 as the title section and keeps its ToC in content', () => {
    const [title, ...rest] = parseMarkdownSections(RULES_MD);

    expect(title.isTitle).toBe(true);
    expect(title).not.toHaveProperty('isExpanded');
    expect(title).not.toHaveProperty('subsections');
    expect(title.content).toBe(
      'A drinking game about nails.\n\n* [I - Setup](#i---setup)\n* [II - Play](#ii---play)',
    );
    rest.forEach((s) => expect(s.isTitle).toBe(false));
  });

  it('gives the title section a subsections array when it has h2 children', () => {
    const [title] = parseMarkdownSections('# Title\nIntro\n## Child\nChild text');
    expect(title.content).toBe('Intro');
    expect(title.subsections).toEqual([
      { title: 'Child', level: 2, isExpanded: false, subsections: [], content: 'Child text' },
    ]);
  });

  it('trims surrounding blank lines from section content', () => {
    const [, section] = parseMarkdownSections('# T\n# A\n\n\n  Body  \n\n\n# B');
    expect(section.content).toBe('Body');
  });

  it('leaves content empty for headings with no body', () => {
    const sections = parseMarkdownSections('# T\n# A\n# B');
    expect(sections[1].content).toBe('');
    expect(sections[2].content).toBe('');
  });

  it('strips image lines but keeps other content', () => {
    const [, section] = parseMarkdownSections('# T\n# A\nBefore\n![diagram](img/stump.png)\nAfter');
    expect(section.content).toBe('Before\nAfter');
  });

  it('preserves inline code', () => {
    const [, section] = parseMarkdownSections('# T\n# A\nUse `hammer` twice');
    expect(section.content).toBe('Use `hammer` twice');
  });

  it('treats h4+ and headings without a space as body text', () => {
    const [, section] = parseMarkdownSections('# T\n# A\n#### Deep\n#NoSpace\nText');
    expect(section.subsections).toEqual([]);
    expect(section.content).toBe('#### Deep\n#NoSpace\nText');
  });

  it('folds preamble text before the first heading into the first section', () => {
    const sections = parseMarkdownSections('stray preamble\n# Title\nIntro');
    expect(sections).toHaveLength(1);
    expect(sections[0].content).toBe('stray preamble\nIntro');
  });

  it('drops an h2 heading that appears before any h1, folding its body into the first h1 (current behavior)', () => {
    const sections = parseMarkdownSections('## Orphan\nOrphan text\n# Title\nIntro');
    expect(sections).toEqual([
      { title: 'Title', level: 1, isTitle: true, content: 'Orphan text\nIntro' },
    ]);
  });

  it('resets h2/h3 context when a new h1 starts', () => {
    const sections = parseMarkdownSections('# T\n# A\n## A.1\n### A.1.a\nx\n# B\nB body');
    expect(sections[2]).toMatchObject({ title: 'B', content: 'B body', subsections: [] });
    expect(sections[1].subsections[0].subsections[0].content).toBe('x');
  });

  // BUG: an h3 directly under an h1 (no h2 in between) is never attached to
  // the tree, so the heading and its body silently disappear. The "### "
  // branch only pushes when currentSubsection exists, and "# " resets it.
  // src/services/contentService.js:230-243
  it.skip('keeps an h3 that appears directly under an h1', () => {
    const sections = parseMarkdownSections('# T\n# A\nA body\n### A.x\nDeep body\n# B');
    expect(JSON.stringify(sections)).toContain('Deep body');
  });

  it('assigns h2 content even when it is followed directly by an h3', () => {
    const [, a] = parseMarkdownSections('# T\n# A\n## A.1\nA.1 intro\n### A.1.a\nDeep');
    expect(a.subsections[0].content).toBe('A.1 intro');
    expect(a.subsections[0].subsections[0].content).toBe('Deep');
  });
});

// ── buildExpansionSections ──────────────────────────────────────────────────

describe('buildExpansionSections', () => {
  const MAIN = '# Expansions\n\nOptional rule packs.\nPick any.';

  it('returns a placeholder when there is no content at all', () => {
    expect(buildExpansionSections([])).toEqual({
      mainContent: '# Expansions\n\nNo content available.',
      sections: [{ title: 'Expansions', level: 1, isTitle: true, content: 'No content available.' }],
    });
  });

  it('uses the main README (minus its heading and blank line) as the title section', () => {
    const { sections } = buildExpansionSections([MAIN]);
    expect(sections).toEqual([
      { title: 'Expansions', level: 1, isTitle: true, content: 'Optional rule packs.\nPick any.' },
    ]);
  });

  it('joins all non-null texts into mainContent for RAG ingestion', () => {
    const a = '# Alpha\nAlpha body';
    const b = '# Beta\nBeta body';
    const { mainContent } = buildExpansionSections([MAIN, a, null, b]);
    expect(mainContent).toBe(`${MAIN}\n\n---\n\n${a}\n\n---\n\n${b}`);
  });

  it('skips null expansion READMEs', () => {
    const { sections } = buildExpansionSections([MAIN, null, '# Alpha\nBody', null]);
    expect(sections.map((s) => s.title)).toEqual(['Expansions', 'Alpha']);
  });

  it('falls back to placeholder title content when the main README is missing', () => {
    const { sections, mainContent } = buildExpansionSections([null, '# Alpha\nBody']);
    expect(sections[0].content).toBe('No content available.');
    expect(mainContent).toBe('# Alpha\nBody');
  });

  it('parses an expansion with only an h1 and body', () => {
    const { sections } = buildExpansionSections([MAIN, '# Alpha\nLine 1\nLine 2\n']);
    expect(sections[1]).toEqual({
      title: 'Alpha',
      content: 'Line 1\nLine 2',
      level: 1,
      isExpanded: false,
      subsections: [],
    });
  });

  it('parses h2 subsections in order', () => {
    const md = '# Alpha\n## Setup\nSetup text\n## Scoring\nScoring text';
    const { sections } = buildExpansionSections([MAIN, md]);
    expect(sections[1].subsections).toEqual([
      { title: 'Setup', content: 'Setup text', level: 2, isExpanded: false, subsections: [] },
      { title: 'Scoring', content: 'Scoring text', level: 2, isExpanded: false, subsections: [] },
    ]);
  });

  it('creates one top-level section per h1, across files', () => {
    const md1 = '# Alpha\n## A.1\nA1\n# Alpha Two\nA2';
    const md2 = '# Beta\nB';
    const { sections } = buildExpansionSections([MAIN, md1, md2]);
    expect(sections.map((s) => s.title)).toEqual(['Expansions', 'Alpha', 'Alpha Two', 'Beta']);
    expect(sections[1].subsections).toEqual([
      { title: 'A.1', content: 'A1', level: 2, isExpanded: false, subsections: [] },
    ]);
    expect(sections[2].content).toBe('A2');
    expect(sections[3].content).toBe('B');
  });

  it('ignores an empty expansion README', () => {
    const { sections } = buildExpansionSections([MAIN, '']);
    expect(sections).toHaveLength(1);
  });

  // BUG: In buildExpansionSections an h1's body text is only saved at end of
  // file, and only when no h2 is open. Text between "# Title" and its first
  // "## " is discarded (the "## " branch resets currentContent without saving
  // it), and so is the body of any h1 that is followed by another "# " (the
  // "# " branch pushes the previous section without assigning content).
  // parseMarkdownSections keeps this text. src/services/contentService.js:95-126
  it.skip('keeps intro text between an expansion h1 and its first h2', () => {
    const md = '# Alpha\nAlpha intro\n## Setup\nSetup text';
    const { sections } = buildExpansionSections([MAIN, md]);
    expect(sections[1].content).toBe('Alpha intro');
  });

  // BUG: same root cause as above (src/services/contentService.js:95-111).
  it.skip('keeps the body of an h1 that is followed by another h1 in the same file', () => {
    const md = '# Alpha\nAlpha body\n# Alpha Two\nTwo body';
    const { sections } = buildExpansionSections([MAIN, md]);
    expect(sections[1].content).toBe('Alpha body');
  });

  // BUG: h3 bodies in expansions are assigned to the parent h2 instead of the
  // h3. The "### " branch pushes the h3 with content '' and never updates it;
  // the next "## " (or end of file) calls finalizeContent() for the h2, which
  // overwrites the h2's own text with the h3's body.
  // src/services/contentService.js:126-137, 113-115, 144-146
  it.skip('assigns h3 body text to the h3, not its parent h2', () => {
    const md = '# Alpha\n## Setup\nSetup text\n### Detail\nDetail text\n## Scoring\nScoring text';
    const { sections } = buildExpansionSections([MAIN, md]);
    const setup = sections[1].subsections[0];
    expect(setup.content).toBe('Setup text');
    expect(setup.subsections[0]).toMatchObject({ title: 'Detail', content: 'Detail text' });
  });
});

// ── getCachedContent / save* ────────────────────────────────────────────────

describe('cache read/write', () => {
  it('returns nulls on a cache miss', async () => {
    await expect(getCachedContent()).resolves.toEqual({
      rulesMarkdown: null,
      expansionTexts: null,
      lastFetchDate: null,
      rulesLastSynced: null,
      expansionsLastSynced: null,
      stumpMarkdown: null,
      stumpLastSynced: null,
    });
  });

  it('returns every cached value on a cache hit', async () => {
    await AsyncStorage.multiSet([
      [CACHE_KEYS.RULES_MARKDOWN, '# Rules'],
      [CACHE_KEYS.EXPANSION_TEXTS, '["# Expansions"]'],
      [CACHE_KEYS.STUMP_MARKDOWN, '# Stump'],
    ]);
    await saveLastFetchDate('d0');
    await saveRulesLastSynced('d1');
    await saveExpansionsLastSynced('d2');
    await saveStumpLastSynced('d3');

    await expect(getCachedContent()).resolves.toEqual({
      rulesMarkdown: '# Rules',
      expansionTexts: '["# Expansions"]',
      lastFetchDate: 'd0',
      rulesLastSynced: 'd1',
      expansionsLastSynced: 'd2',
      stumpMarkdown: '# Stump',
      stumpLastSynced: 'd3',
    });
  });

  it('save* helpers write to their cache keys', async () => {
    await saveLastFetchDate('a');
    await saveRulesLastSynced('b');
    await saveExpansionsLastSynced('c');
    await saveStumpLastSynced('d');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(CACHE_KEYS.LAST_FETCH_DATE, 'a');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(CACHE_KEYS.RULES_LAST_SYNCED, 'b');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(CACHE_KEYS.EXPANSIONS_LAST_SYNCED, 'c');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(CACHE_KEYS.STUMP_LAST_SYNCED, 'd');
  });
});

// ── fetchRules / fetchStumpRules ────────────────────────────────────────────

describe.each([
  ['fetchRules', fetchRules, CONTENT_URL, CACHE_KEYS.RULES_MARKDOWN],
  ['fetchStumpRules', fetchStumpRules, STUMP_URL, CACHE_KEYS.STUMP_MARKDOWN],
])('%s', (name, fetchFn, url, cacheKey) => {
  it('fetches, caches, and parses the markdown', async () => {
    routeFetch({ [url]: textResponse(RULES_MD) });

    const result = await fetchFn();

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(url, {});
    expect(result.success).toBe(true);
    expect(result.rulesText).toBe(RULES_MD);
    expect(result.sections).toEqual(parseMarkdownSections(RULES_MD));
    expect(await AsyncStorage.getItem(cacheKey)).toBe(RULES_MD);
    expect(getEventLog()[0]).toMatchObject({ source: name, type: 'success', url });
  });

  it('returns failure and leaves the cache alone on an HTTP error', async () => {
    await AsyncStorage.setItem(cacheKey, 'cached copy');
    routeFetch({ [url]: textResponse('Not Found', 404) });

    const result = await fetchFn();

    expect(result).toEqual({ success: false });
    expect(await AsyncStorage.getItem(cacheKey)).toBe('cached copy');
    expect(getEventLog()[0]).toMatchObject({ source: name, type: 'error', url });
    expect(getEventLog()[0].message).toMatch(/^HTTP 404 after \d+ms$/);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('returns failure on a network error (offline)', async () => {
    await AsyncStorage.setItem(cacheKey, 'cached copy');
    routeFetch({ [url]: new TypeError('Network request failed') });

    const result = await fetchFn();

    expect(result).toEqual({ success: false });
    expect(await AsyncStorage.getItem(cacheKey)).toBe('cached copy');
    expect(getEventLog()[0]).toMatchObject({
      type: 'error',
      message: 'Network request failed',
      errorName: 'TypeError',
    });
  });

  it('times out after 20s', async () => {
    global.fetch = jest.fn(() => new Promise(() => {}));

    const pending = fetchFn();
    await jest.advanceTimersByTimeAsync(19_999);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({ success: false });
    expect(getEventLog()[0]).toMatchObject({ type: 'error', message: 'Request timed out' });
  });

  // BUG (low severity): fetchWithTimeout races fetch against a setTimeout that
  // is never cleared, so every successful request leaves a 20s timer pending
  // (one per README on each launch/refresh). src/services/contentService.js:52-57
  it.skip('does not leave the timeout timer pending after a successful fetch', async () => {
    routeFetch({ [url]: textResponse(RULES_MD) });
    await fetchFn();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('fails without touching the network when the force-fail flag is set', async () => {
    setForceContentFetchFailure(true);

    const result = await fetchFn();

    expect(result).toEqual({ success: false });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(getEventLog()[0].message).toBe('Force Content Fetch Failure enabled');
  });
});

// ── fetchExpansions ─────────────────────────────────────────────────────────

describe('fetchExpansions', () => {
  const MAIN = '# Expansions\n\nPick any.';
  const ALPHA = '# Alpha\nAlpha rules';
  const BETA = '# Beta\nBeta rules';
  const DIRECTORY = [
    { type: 'dir', name: 'alpha' },
    { type: 'file', name: 'README.md' },
    { type: 'dir', name: 'beta' },
  ];

  it('lists folders from the GitHub API and fetches each README', async () => {
    routeFetch({
      [GITHUB_API_URL]: jsonResponse(DIRECTORY),
      [EXPANSIONS_URL]: textResponse(MAIN),
      [expansionUrl('alpha')]: textResponse(ALPHA),
      [expansionUrl('beta')]: textResponse(BETA),
    });

    const result = await fetchExpansions();

    const urls = global.fetch.mock.calls.map(([u]) => u);
    expect(urls[0]).toBe(GITHUB_API_URL);
    expect(urls.slice(1).sort()).toEqual(
      [EXPANSIONS_URL, expansionUrl('alpha'), expansionUrl('beta')].sort(),
    );
    expect(urls).not.toContain(expansionUrl('README.md'));

    expect(result.success).toBe(true);
    expect(result.allExpansionTexts).toEqual([MAIN, ALPHA, BETA]);
    expect(result.sections.map((s) => s.title)).toEqual(['Expansions', 'Alpha', 'Beta']);
    expect(result.mainContent).toBe(buildExpansionSections([MAIN, ALPHA, BETA]).mainContent);
    expect(JSON.parse(await AsyncStorage.getItem(CACHE_KEYS.EXPANSION_TEXTS))).toEqual([MAIN, ALPHA, BETA]);
  });

  it('skips expansions whose README fails, and omits them from the cache', async () => {
    routeFetch({
      [GITHUB_API_URL]: jsonResponse(DIRECTORY),
      [EXPANSIONS_URL]: textResponse(MAIN),
      [expansionUrl('alpha')]: textResponse('nope', 404),
      [expansionUrl('beta')]: new TypeError('Network request failed'),
    });

    const result = await fetchExpansions();

    expect(result.success).toBe(true);
    expect(result.allExpansionTexts).toEqual([MAIN, null, null]);
    expect(result.sections.map((s) => s.title)).toEqual(['Expansions']);
    expect(JSON.parse(await AsyncStorage.getItem(CACHE_KEYS.EXPANSION_TEXTS))).toEqual([MAIN]);
  });

  it('succeeds with just the main README when the directory has no folders', async () => {
    routeFetch({
      [GITHUB_API_URL]: jsonResponse([{ type: 'file', name: 'README.md' }]),
      [EXPANSIONS_URL]: textResponse(MAIN),
    });

    const result = await fetchExpansions();

    expect(result.success).toBe(true);
    expect(result.allExpansionTexts).toEqual([MAIN]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it.each([403, 429])('reports rate limiting on HTTP %i without fetching READMEs', async (status) => {
    routeFetch({ [GITHUB_API_URL]: jsonResponse({ message: 'rate limited' }, status) });

    const result = await fetchExpansions();

    expect(result).toEqual({ success: false, rateLimited: true });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(getEventLog()[0]).toMatchObject({
      source: 'fetchExpansions',
      type: 'error',
      message: `Rate limited (HTTP ${status})`,
    });
  });

  it('fails (not rate limited) on other API errors', async () => {
    routeFetch({ [GITHUB_API_URL]: jsonResponse({}, 500) });

    const result = await fetchExpansions();

    expect(result).toEqual({ success: false });
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('fails when the API payload is not a directory listing', async () => {
    routeFetch({ [GITHUB_API_URL]: jsonResponse({ message: 'Not Found' }) });

    await expect(fetchExpansions()).resolves.toEqual({ success: false });
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('fails and keeps the old cache when the main README cannot be fetched', async () => {
    await AsyncStorage.setItem(CACHE_KEYS.EXPANSION_TEXTS, '["old"]');
    routeFetch({
      [GITHUB_API_URL]: jsonResponse(DIRECTORY),
      [EXPANSIONS_URL]: textResponse('', 500),
      [expansionUrl('alpha')]: textResponse(ALPHA),
      [expansionUrl('beta')]: textResponse(BETA),
    });

    const result = await fetchExpansions();

    expect(result).toEqual({ success: false });
    expect(await AsyncStorage.getItem(CACHE_KEYS.EXPANSION_TEXTS)).toBe('["old"]');
    expect(getEventLog()[0].message).toBe('Main expansions README fetch failed');
  });

  it('fails when offline', async () => {
    routeFetch({ [GITHUB_API_URL]: new TypeError('Network request failed') });

    await expect(fetchExpansions()).resolves.toEqual({ success: false });
  });

  it('fails without touching the network when the force-fail flag is set', async () => {
    setForceContentFetchFailure(true);

    await expect(fetchExpansions()).resolves.toEqual({ success: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

// ── Force-fail debug flag ───────────────────────────────────────────────────

describe('initContentFlags', () => {
  const FLAG_KEY = '@lnl_force_content_fetch_failure';

  it('enables force-fail when the persisted flag is "true"', async () => {
    await AsyncStorage.setItem(FLAG_KEY, 'true');
    await initContentFlags();

    routeFetch({ [CONTENT_URL]: textResponse(RULES_MD) });
    await expect(fetchRules()).resolves.toEqual({ success: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([null, 'false', 'yes'])('leaves force-fail off when the persisted flag is %p', async (value) => {
    setForceContentFetchFailure(true);
    if (value !== null) await AsyncStorage.setItem(FLAG_KEY, value);
    await initContentFlags();

    routeFetch({ [CONTENT_URL]: textResponse(RULES_MD) });
    await expect(fetchRules()).resolves.toMatchObject({ success: true });
  });

  it('setForceContentFetchFailure coerces to boolean', async () => {
    setForceContentFetchFailure('');
    routeFetch({ [CONTENT_URL]: textResponse(RULES_MD) });
    await expect(fetchRules()).resolves.toMatchObject({ success: true });

    setForceContentFetchFailure(1);
    await expect(fetchRules()).resolves.toEqual({ success: false });
  });
});
