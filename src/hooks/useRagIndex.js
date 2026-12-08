import { useEffect, useRef, useState } from 'react';
import { buildIndex } from '../services/ragService';

/**
 * Builds the retrieval index (and keeps the raw rulebooks for the cloud prompt).
 * Returns null when there is no content yet.
 */
export function buildRagIndex(rules, expansions, stump) {
  if (!rules && !expansions && !stump) return null;
  const index = buildIndex(rules || '', expansions || '', stump || '');
  index.rawRules = rules || '';
  index.rawExpansions = expansions || '';
  index.rawStump = stump || '';
  return index;
}

/**
 * Rebuilds the RAG index whenever any rulebook changes. The index lives in a ref so
 * the assistant always reads the latest one without re-rendering on every rebuild.
 */
export function useRagIndex(rules, expansions, stump) {
  const ragIndexRef = useRef(null);
  const [ragIndexReady, setRagIndexReady] = useState(false);
  const [ragChunkCount, setRagChunkCount] = useState(0);

  useEffect(() => {
    const index = buildRagIndex(rules, expansions, stump);
    if (!index) return;
    ragIndexRef.current = index;
    setRagChunkCount(index.totalChunks);
    setRagIndexReady(index.totalChunks > 0);
  }, [rules, expansions, stump]);

  return { ragIndexRef, ragIndexReady, ragChunkCount };
}
