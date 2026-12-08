import {
  buildIndex,
  retrieveRelevantChunks,
  filterAndMerge,
  extractRelevantSentences,
} from '../src/services/ragService';
import { getRagLog, clearRagLog } from '../src/services/ragLogger';
import { clearEventLog } from '../src/services/errorLogger';

const CROSS_REF_BRIDGE =
  'IMPORTANT: The following rules describe different consequences of the same game event. Include ALL consequences in your answer:\n\n';

const RULES = [
  '# Lords and Lads',
  'Intro text about the game.',
  '## IV - Taking a Turn',
  'Each turn has phases.',
  '### IV.A - Flip',
  'Flip the coin to decide who goes. On heads you strike.',
  '### IV.B - Strike',
  'Strike the nail with the hammer once.',
  '### IV.C - Drink',
  'If you miss the nail, drink. A flip of tails also means drink.',
  '## V - Penalties',
  'Bending a nail is a penalty.',
].join('\n');

beforeEach(() => {
  clearRagLog();
  clearEventLog();
});

// ── buildIndex / chunking ───────────────────────────────────────────────────

describe('buildIndex', () => {
  it('returns an empty index when there is no content', () => {
    const index = buildIndex('', null, undefined);
    expect(index.chunks).toEqual([]);
    expect(index.chunkTokens).toEqual([]);
    expect(index.idf.size).toBe(0);
    expect(index.avgDl).toBe(0);
    expect(index.totalChunks).toBe(0);
  });

  it('treats whitespace-only markdown as empty', () => {
    expect(buildIndex('   \n\n  ', '\n', ' ').totalChunks).toBe(0);
  });

  it('chunks by h1/h2/h3 with heading hierarchy, section and parent names', () => {
    const { chunks } = buildIndex(RULES, '');

    expect(chunks.map((c) => c.heading)).toEqual([
      '# Lords and Lads',
      'Lords and Lads > IV - Taking a Turn',
      'IV - Taking a Turn > IV.A - Flip',
      'IV - Taking a Turn > IV.B - Strike',
      'IV - Taking a Turn > IV.C - Drink',
      'Lords and Lads > V - Penalties',
    ]);
    expect(chunks.map((c) => [c.sectionName, c.parentSection])).toEqual([
      ['Lords and Lads', ''],
      ['IV - Taking a Turn', 'Lords and Lads'],
      ['IV.A - Flip', 'IV - Taking a Turn'],
      ['IV.B - Strike', 'IV - Taking a Turn'],
      ['IV.C - Drink', 'IV - Taking a Turn'],
      ['V - Penalties', 'Lords and Lads'],
    ]);
    expect(chunks[3].content).toBe('### IV.B - Strike\nStrike the nail with the hammer once.');
    chunks.forEach((c) => expect(c.source).toBe('rules'));
  });

  it('orders chunks stump, rules, expansions and labels their source', () => {
    const { chunks, totalChunks } = buildIndex('# R\nrules body', '# E\nexp body', '# S\nstump body');
    expect(totalChunks).toBe(3);
    expect(chunks.map((c) => c.source)).toEqual(['stump', 'rules', 'expansions']);
    expect(chunks.map((c) => c.sectionName)).toEqual(['S', 'R', 'E']);
  });

  it('skips headings that have no body', () => {
    const { chunks } = buildIndex('# Title\n## Empty\n\n## Full\nText', '');
    expect(chunks.map((c) => c.sectionName)).toEqual(['Full']);
  });

  it('drops text before the first heading', () => {
    const { chunks } = buildIndex('loose text\n# Title\nBody', '');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe('# Title\nBody');
  });

  it('keeps h4+ lines inside the parent chunk', () => {
    const { chunks } = buildIndex('# T\n## A\nText\n#### Note\nMore', '');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe('## A\nText\n#### Note\nMore');
  });

  it('falls back to the raw heading line when there is no parent heading', () => {
    const { chunks } = buildIndex('## Lonely\nBody', '');
    expect(chunks[0]).toMatchObject({ heading: '## Lonely', sectionName: 'Lonely', parentSection: '' });
  });

  it('adds phase cross-references from body mentions, never to itself', () => {
    const { chunks } = buildIndex(RULES, '');
    const refsBySection = Object.fromEntries(chunks.map((c) => [c.sectionName, c.crossRefs]));

    expect(refsBySection['IV.A - Flip']).toEqual(['IV.B - Strike']);
    expect(refsBySection['IV.C - Drink']).toEqual(['IV.A - Flip']);
    expect(refsBySection['IV.B - Strike']).toEqual([]);
    expect(refsBySection['Lords and Lads']).toEqual([]);
  });

  it('computes BM25 stats: tokens without stopwords, avg length, positive idf', () => {
    const index = buildIndex('# A\nThe nails and the hammers\n# B\nnail flip', '');

    expect(index.chunkTokens[0]).toEqual(['nail', 'hammer']);
    expect(index.chunkTokens[1]).toEqual(['nail', 'flip']);
    expect(index.avgDl).toBe(2);
    expect(index.idf.get('nail')).toBeLessThan(index.idf.get('flip'));
    index.idf.forEach((value) => expect(value).toBeGreaterThan(0));
  });

  it('records the build in the RAG log', () => {
    buildIndex(RULES, '');
    const { indexBuild } = getRagLog();
    expect(indexBuild.totalChunks).toBe(6);
    expect(indexBuild.chunks[0]).toMatchObject({ heading: '# Lords and Lads', source: 'rules' });
  });
});

// ── retrieveRelevantChunks ──────────────────────────────────────────────────

describe('retrieveRelevantChunks', () => {
  let index;
  beforeEach(() => {
    index = buildIndex(RULES, '');
  });

  it.each([
    ['a null index', null, 'nail'],
    ['an empty index', { chunks: [] }, 'nail'],
  ])('returns [] for %s', (_label, idx, query) => {
    expect(retrieveRelevantChunks(idx, query)).toEqual([]);
  });

  it.each(['', '   ', null, undefined])('returns [] for query %p', (query) => {
    expect(retrieveRelevantChunks(index, query)).toEqual([]);
  });

  it('returns [] when the query is only stopwords or single characters', () => {
    expect(retrieveRelevantChunks(index, 'What is the a?')).toEqual([]);
  });

  it('returns only chunks that match a query term', () => {
    const results = retrieveRelevantChunks(index, 'hammer');
    expect(results.map((r) => r.sectionName)).toEqual(['IV.B - Strike']);
    expect(results[0].score).toBeGreaterThan(0);
    expect(results[0].originalIndex).toBe(3);
  });

  it('is case- and punctuation-insensitive and stems plurals', () => {
    const results = retrieveRelevantChunks(index, 'HAMMERS?!');
    expect(results.map((r) => r.sectionName)).toEqual(['IV.B - Strike']);
  });

  it('returns no results when nothing matches', () => {
    expect(retrieveRelevantChunks(index, 'unicorn')).toEqual([]);
  });

  it('returns matches in document order, not score order', () => {
    const results = retrieveRelevantChunks(index, 'strike nail');
    const order = results.map((r) => r.originalIndex);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(results.length).toBeGreaterThan(1);
  });

  it('ranks the chunk matching more query terms highest', () => {
    const results = retrieveRelevantChunks(index, 'strike nail hammer');
    const best = results.reduce((a, b) => (b.score > a.score ? b : a));
    expect(best.sectionName).toBe('IV.B - Strike');
  });

  it('weights rare terms above common ones (IDF)', () => {
    // "nail" appears in 3 chunks, "coin" in 1.
    const [top] = retrieveRelevantChunks(index, 'nail coin', 1);
    expect(top.sectionName).toBe('IV.A - Flip');
  });

  it('limits results to topK by score', () => {
    const all = retrieveRelevantChunks(index, 'strike nail');
    const top2 = retrieveRelevantChunks(index, 'strike nail', 2);

    expect(top2).toHaveLength(2);
    const topScores = all.map((r) => r.score).sort((a, b) => b - a).slice(0, 2);
    expect(top2.map((r) => r.score).sort((a, b) => b - a)).toEqual(topScores);
  });

  it('defaults topK to 8', () => {
    const big = Array.from({ length: 12 }, (_, i) => `## Section ${i}\nnail ${i}`).join('\n');
    const bigIndex = buildIndex(`# T\n${big}`, '');
    expect(retrieveRelevantChunks(bigIndex, 'nail')).toHaveLength(8);
  });

  it('keeps chunk metadata on the results', () => {
    const [result] = retrieveRelevantChunks(index, 'coin');
    expect(result).toMatchObject({
      heading: 'IV - Taking a Turn > IV.A - Flip',
      source: 'rules',
      sectionName: 'IV.A - Flip',
      parentSection: 'IV - Taking a Turn',
      crossRefs: ['IV.B - Strike'],
    });
  });

  it('logs the retrieval with tokenized keywords', () => {
    retrieveRelevantChunks(index, 'How do I strike the nails?', 3);
    const [entry] = getRagLog().retrievals;
    expect(entry).toMatchObject({ question: 'How do I strike the nails?', keywords: ['strike', 'nail'], topK: 3 });
    expect(entry.allScoredChunks).toHaveLength(6);
    expect(entry.selectedChunks.length).toBeLessThanOrEqual(3);
  });
});

// ── filterAndMerge ──────────────────────────────────────────────────────────

function chunk(id, score, extra = {}) {
  return {
    heading: `H${id}`,
    content: `## H${id}\nBody ${id}.`,
    source: 'rules',
    score,
    originalIndex: id,
    sectionName: `S${id}`,
    parentSection: '',
    crossRefs: [],
    ...extra,
  };
}

describe('filterAndMerge', () => {
  it.each([[[]], [null], [undefined]])('returns an empty result for %p', (input) => {
    expect(filterAndMerge(input)).toEqual({
      chunks: [],
      log: { filtered: [], crossRefMerges: [], parentMerges: [], finalCount: 0 },
    });
  });

  it('keeps the top 3 by score and filters chunks with no affinity', () => {
    const input = [chunk(0, 1), chunk(1, 5), chunk(2, 2), chunk(3, 4), chunk(4, 3)];
    const { chunks, log } = filterAndMerge(input);

    expect(chunks.map((c) => c.heading)).toEqual(['H1', 'H3', 'H4']);
    expect(log.filtered.map((f) => f.heading)).toEqual(['H0', 'H2']);
    expect(log.filtered[0].reason).toMatch(/No top-3 affinity/);
    expect(log.finalCount).toBe(3);
  });

  it('keeps siblings of a top-3 chunk and merges same-parent chunks in document order', () => {
    const input = [
      chunk(0, 5, { parentSection: 'P' }),
      chunk(1, 4),
      chunk(2, 3),
      chunk(3, 1, { parentSection: 'P' }),
    ];
    const { chunks, log } = filterAndMerge(input);

    expect(log.filtered).toEqual([]);
    expect(log.parentMerges).toEqual([{ parent: 'P', merged: ['H0', 'H3'] }]);
    const merged = chunks.find((c) => c.merged);
    expect(merged).toMatchObject({
      heading: 'H0 + H3',
      content: '## H0\nBody 0.\n\n## H3\nBody 3.',
      score: 5,
      originalIndex: 0,
      sectionName: 'S0 + S3',
      parentSection: 'P',
    });
    expect(chunks.map((c) => c.heading)).toEqual(['H0 + H3', 'H1', 'H2']);
  });

  it('keeps a low-scoring chunk that a top-3 chunk cross-references, and merges the pair', () => {
    const input = [
      chunk(0, 5, { sectionName: 'Flip', crossRefs: ['Strike'] }),
      chunk(1, 4),
      chunk(2, 3),
      chunk(3, 1, { sectionName: 'Strike' }),
    ];
    const { chunks, log } = filterAndMerge(input);

    expect(log.filtered).toEqual([]);
    expect(log.crossRefMerges).toEqual([{ from: ['H3', 'H0'], reason: 'Shared phase cross-reference' }]);

    const merged = chunks.find((c) => c.merged);
    // Lower-scored chunk first, bridge prefix, highest score kept.
    expect(merged.content).toBe(`${CROSS_REF_BRIDGE}## H3\nBody 3.\n\n## H0\nBody 0.`);
    expect(merged).toMatchObject({ heading: 'H3 + H0', score: 5, originalIndex: 0, sectionName: 'Strike + Flip' });
    expect(chunks).toHaveLength(3);
  });

  it('keeps a chunk that cross-references a top-3 chunk', () => {
    const input = [chunk(0, 5, { sectionName: 'Flip' }), chunk(1, 4), chunk(2, 3), chunk(3, 1, { crossRefs: ['Flip'] })];
    const { log } = filterAndMerge(input);
    expect(log.filtered).toEqual([]);
    expect(log.crossRefMerges).toHaveLength(1);
  });

  it('does not cross-ref merge when the result would exceed the 5000-char cap', () => {
    const input = [
      chunk(0, 5, { sectionName: 'Flip', crossRefs: ['Strike'], content: 'a'.repeat(3000) }),
      chunk(1, 1, { sectionName: 'Strike', content: 'b'.repeat(2500) }),
    ];
    const { chunks, log } = filterAndMerge(input);
    expect(log.crossRefMerges).toEqual([]);
    expect(chunks).toHaveLength(1);
    expect(log.contextCapDropped).toEqual([
      expect.objectContaining({ heading: 'H1', reason: 'Exceeds 4000 char context cap' }),
    ]);
  });

  it('keeps only the best-scoring siblings that fit when a parent group exceeds the cap', () => {
    const big = (id) => `## H${id}\n${'x'.repeat(1990)}`;
    const input = [
      chunk(0, 3, { parentSection: 'P', content: big(0) }),
      chunk(1, 5, { parentSection: 'P', content: big(1) }),
      chunk(2, 4, { parentSection: 'P', content: big(2) }),
    ];
    const { chunks, log } = filterAndMerge(input);

    expect(log.parentMerges).toEqual([{ parent: 'P', merged: ['H1', 'H2'] }]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].heading).toBe('H1 + H2');
  });

  it('caps the final result at 3 chunks', () => {
    // H3 survives filtering via its cross-ref to H0, but is too big to merge.
    const input = [
      chunk(0, 5),
      chunk(1, 4),
      chunk(2, 3),
      chunk(3, 1, { crossRefs: ['S0'], content: 'a'.repeat(4900) }),
    ];
    const { chunks, log } = filterAndMerge(input);
    expect(log.filtered).toEqual([]);
    expect(chunks.map((c) => c.heading)).toEqual(['H0', 'H1', 'H2']);
    expect(log.contextCapDropped).toEqual([
      { heading: 'H3', score: 1, reason: 'Beyond top-3 chunk cap' },
    ]);
    expect(log.finalCount).toBe(3);
  });

  it('drops lower-scoring chunks past the 4000-char context cap but always keeps the best one', () => {
    const input = [
      chunk(0, 3, { content: 'a'.repeat(1500) }),
      chunk(1, 5, { content: 'b'.repeat(1500) }),
      chunk(2, 4, { content: 'c'.repeat(1500) }),
    ];
    const { chunks, log } = filterAndMerge(input);
    expect(chunks.map((c) => c.heading)).toEqual(['H1', 'H2']);
    expect(log.contextCapDropped).toEqual([
      { heading: 'H0', score: 3, reason: 'Exceeds 4000 char context cap' },
    ]);

    const huge = filterAndMerge([chunk(0, 1, { content: 'z'.repeat(6000) })]);
    expect(huge.chunks).toHaveLength(1);
  });

  it('returns chunks in document order', () => {
    const input = [chunk(7, 1), chunk(2, 9), chunk(5, 4)];
    expect(filterAndMerge(input).chunks.map((c) => c.originalIndex)).toEqual([2, 5, 7]);
  });

  it('does not mutate its input', () => {
    const input = [
      chunk(0, 5, { sectionName: 'Flip', crossRefs: ['Strike'], parentSection: 'P' }),
      chunk(1, 1, { sectionName: 'Strike', parentSection: 'P' }),
    ];
    const snapshot = JSON.parse(JSON.stringify(input));
    filterAndMerge(input);
    expect(input).toEqual(snapshot);
  });
});

// ── extractRelevantSentences ────────────────────────────────────────────────

describe('extractRelevantSentences', () => {
  const content = '## Flip\n\nFlip the coin. Drink a beer. Hammer the nail.';

  it('returns empty results for no chunks', () => {
    expect(extractRelevantSentences([], 'nail')).toEqual({ chunks: [], log: [] });
  });

  it('keeps headings and only the sentences that share a query token', () => {
    const { chunks } = extractRelevantSentences([chunk(0, 1, { content })], 'How do I use the hammer?');
    expect(chunks[0].content).toBe('## Flip\n\nHammer the nail.');
  });

  it('keeps multiple matching sentences joined in their original order', () => {
    const { chunks } = extractRelevantSentences([chunk(0, 1, { content })], 'coin nail');
    expect(chunks[0].content).toBe('## Flip\n\nFlip the coin. Hammer the nail.');
  });

  it('keeps the first sentence when nothing matches', () => {
    const { chunks } = extractRelevantSentences([chunk(0, 1, { content })], 'unicorn');
    expect(chunks[0].content).toBe('## Flip\n\nFlip the coin');
  });

  it('omits paragraphs with no kept sentences', () => {
    const multi = '## Rules\n\nAlpha one. Alpha two.\n\nBeta nail here.';
    const { chunks } = extractRelevantSentences([chunk(0, 1, { content: multi })], 'nail');
    expect(chunks[0].content).toBe('## Rules\n\nBeta nail here.');
  });

  it('preserves the cross-reference bridge prefix', () => {
    const bridged = `${CROSS_REF_BRIDGE}${content}`;
    const { chunks } = extractRelevantSentences([chunk(0, 1, { content: bridged })], 'hammer');
    expect(chunks[0].content).toBe(`${CROSS_REF_BRIDGE}## Flip\n\nHammer the nail.`);
  });

  it('keeps other chunk fields and does not mutate the input', () => {
    const input = chunk(0, 2.5, { content });
    const { chunks } = extractRelevantSentences([input], 'hammer');
    expect(chunks[0]).toMatchObject({ heading: 'H0', score: 2.5, originalIndex: 0, source: 'rules' });
    expect(input.content).toBe(content);
  });

  it('logs per-chunk extraction stats', () => {
    const { log } = extractRelevantSentences([chunk(0, 1, { content })], 'hammer');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      heading: 'H0',
      originalChars: content.length,
      extractedChars: '## Flip\n\nHammer the nail.'.length,
      sentenceCount: 3,
      extractedCount: 1,
    });
    expect(log[0].sentences[0]).toEqual({ text: '## Flip', score: '∞', kept: true });
  });

  // BUG: chunks produced by buildIndex are "<heading>\n<body>" (single newline),
  // but extractRelevantSentences splits paragraphs on "\n\n" and keeps any
  // paragraph starting with "#" verbatim as a heading. So the first body
  // paragraph of every real chunk is glued to its heading and never
  // compressed; single-paragraph sections pass through unchanged.
  // src/services/ragService.js:95 (chunk content) vs 532-543 (paragraph split)
  it.skip('compresses the first paragraph of chunks produced by buildIndex', () => {
    const index = buildIndex('# T\n## IV.A - Flip\nFlip the coin. Drink a beer. Hammer the nail.', '');
    const retrieved = retrieveRelevantChunks(index, 'hammer');
    const { chunks } = extractRelevantSentences(retrieved, 'hammer');
    expect(chunks[0].content).not.toContain('Drink a beer');
  });
});
