import {
  normalizeSearchQuery,
  highlightMatches,
  decodeHtmlEntities,
} from '../src/utils/searchUtils';

describe('normalizeSearchQuery', () => {
  it('trims leading and trailing whitespace', () => {
    expect(normalizeSearchQuery('  nails \n')).toBe('nails');
  });

  it('keeps internal whitespace', () => {
    expect(normalizeSearchQuery(' hammer  test ')).toBe('hammer  test');
  });

  it.each([null, undefined, 42, {}, ['nails']])('coerces non-string %p to an empty string', (value) => {
    expect(normalizeSearchQuery(value)).toBe('');
  });

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeSearchQuery('   ')).toBe('');
  });
});

describe('highlightMatches', () => {
  it('wraps every occurrence in markdown bold', () => {
    expect(highlightMatches('nail one nail two', 'nail')).toBe('**nail** one **nail** two');
  });

  it('matches case-insensitively and preserves the original casing', () => {
    expect(highlightMatches('Nail and NAIL', 'nail')).toBe('**Nail** and **NAIL**');
  });

  it('matches inside longer words', () => {
    expect(highlightMatches('Nails are hammered', 'nail')).toBe('**Nail**s are hammered');
  });

  it('trims the query so the bold markers hug the match', () => {
    expect(highlightMatches('drink the drink', '  drink  ')).toBe('**drink** the **drink**');
  });

  it('treats regex metacharacters in the query literally', () => {
    expect(highlightMatches('Rule (1) applies', '(1)')).toBe('Rule **(1)** applies');
    expect(highlightMatches('a.b and axb', 'a.b')).toBe('**a.b** and axb');
    expect(highlightMatches('cost $5+ or more', '$5+')).toBe('cost **$5+** or more');
    expect(highlightMatches('path a\\b here', 'a\\b')).toBe('path **a\\b** here');
  });

  it('returns the text unchanged when the query is shorter than 2 characters', () => {
    expect(highlightMatches('a b c', 'a')).toBe('a b c');
    expect(highlightMatches('a b c', ' a ')).toBe('a b c');
  });

  it('returns the text unchanged for an empty or non-string query', () => {
    expect(highlightMatches('some text', '')).toBe('some text');
    expect(highlightMatches('some text', null)).toBe('some text');
    expect(highlightMatches('some text', undefined)).toBe('some text');
  });

  it('returns the text unchanged when there is no match', () => {
    expect(highlightMatches('flip the coin', 'hammer')).toBe('flip the coin');
  });

  it('passes through empty and non-string text as-is', () => {
    expect(highlightMatches('', 'nail')).toBe('');
    expect(highlightMatches(null, 'nail')).toBeNull();
    expect(highlightMatches(undefined, 'nail')).toBeUndefined();
    expect(highlightMatches(123, 'nail')).toBe(123);
  });

  it('handles multi-line text', () => {
    expect(highlightMatches('Flip\nthen flip again', 'flip')).toBe('**Flip**\nthen **flip** again');
  });

  // BUG: highlightMatches is not markdown-aware. It is applied to raw section
  // markdown (HighlightedMarkdown.js), so a query that matches inside a link
  // destination rewrites the URL, e.g. `(https://example.com/rules)` becomes
  // `(https://example.com/**rules**)` and the link breaks. Same class of issue:
  // matches inside inline code render literal asterisks, and matches inside
  // existing **bold** produce `****`. In-app ToC anchors survive only because
  // findSectionPath strips non-alphanumerics; external links do not.
  // src/utils/searchUtils.js:28-31
  it.skip('does not alter markdown link destinations', () => {
    const text = 'See the [full rules](https://example.com/rules) for details.';
    expect(highlightMatches(text, 'rules')).toBe(
      'See the [full **rules**](https://example.com/rules) for details.',
    );
  });
});

describe('decodeHtmlEntities', () => {
  it('decodes the supported entities', () => {
    expect(decodeHtmlEntities('Lords &amp; Lads')).toBe('Lords & Lads');
    expect(decodeHtmlEntities('&lt;tag&gt;')).toBe('<tag>');
    expect(decodeHtmlEntities('&quot;quoted&quot;')).toBe('"quoted"');
    expect(decodeHtmlEntities('it&#039;s')).toBe("it's");
  });

  it('decodes every occurrence', () => {
    expect(decodeHtmlEntities('a &amp; b &amp; c')).toBe('a & b & c');
  });

  it('leaves text without entities untouched', () => {
    expect(decodeHtmlEntities('I - Setup')).toBe('I - Setup');
  });

  it('passes through falsy input as-is', () => {
    expect(decodeHtmlEntities('')).toBe('');
    expect(decodeHtmlEntities(null)).toBeNull();
    expect(decodeHtmlEntities(undefined)).toBeUndefined();
  });

  // BUG: &amp; is decoded first, so an escaped entity is decoded twice.
  // "&amp;lt;" should become the literal text "&lt;" but becomes "<".
  // Low impact today (only section titles go through it).
  // src/utils/searchUtils.js:41-42
  it.skip('decodes each entity exactly once (no double-decoding)', () => {
    expect(decodeHtmlEntities('&amp;lt;')).toBe('&lt;');
  });
});
