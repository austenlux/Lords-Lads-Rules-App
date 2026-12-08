import { renderHook } from '@testing-library/react-native';
import { buildRagIndex, useRagIndex } from '../src/hooks/useRagIndex';

const RULES = '# Rules\n\n## Setup\n\nEach lad gets three nails.\n\n## Winning\n\nLast lord standing wins.';
const STUMP = '# Stump\n\n## Swinging\n\nSwing the hammer once per turn.';

describe('buildRagIndex', () => {
  it('returns null when there is no content at all', () => {
    expect(buildRagIndex('', '', '')).toBeNull();
    expect(buildRagIndex(null, undefined, null)).toBeNull();
  });

  it('builds an index and keeps the raw rulebooks for the cloud prompt', () => {
    const index = buildRagIndex(RULES, null, STUMP);
    expect(index.totalChunks).toBeGreaterThan(0);
    expect(index.rawRules).toBe(RULES);
    expect(index.rawExpansions).toBe('');
    expect(index.rawStump).toBe(STUMP);
  });
});

describe('useRagIndex', () => {
  it('is not ready before content arrives', () => {
    const { result } = renderHook(() => useRagIndex(null, null, null));
    expect(result.current.ragIndexReady).toBe(false);
    expect(result.current.ragChunkCount).toBe(0);
    expect(result.current.ragIndexRef.current).toBeNull();
  });

  it('becomes ready once content arrives and rebuilds when it changes', () => {
    const { result, rerender } = renderHook((p) => useRagIndex(p.rules, p.expansions, p.stump), {
      initialProps: { rules: null, expansions: null, stump: null },
    });

    rerender({ rules: RULES, expansions: null, stump: null });
    expect(result.current.ragIndexReady).toBe(true);
    const firstCount = result.current.ragChunkCount;
    expect(firstCount).toBe(result.current.ragIndexRef.current.totalChunks);

    rerender({ rules: RULES, expansions: null, stump: STUMP });
    expect(result.current.ragChunkCount).toBeGreaterThan(firstCount);
    expect(result.current.ragIndexRef.current.rawStump).toBe(STUMP);
  });
});
