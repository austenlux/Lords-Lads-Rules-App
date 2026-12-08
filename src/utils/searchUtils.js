/**
 * Search and text utilities: query normalization, match highlighting, HTML entity decoding.
 */

/** Inline code, `](destination)`, and `**bold**` spans that search highlighting must not touch. */
const PROTECTED_MARKDOWN = /`[^`\n]*`|\]\([^)\n]*\)|\*\*[^*\n]+\*\*/g;

const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'" };

/**
 * Normalize search query: trim and coerce to string so no caller can pass
 * leading/trailing space and break matching or produce invalid markdown.
 */
export function normalizeSearchQuery(query) {
  return (typeof query === 'string' ? query : '').trim();
}

/**
 * Highlight every occurrence of the query in the text using markdown ** for bold.
 * Uses normalized (trimmed) query and wraps the trimmed match in ** so we never
 * produce "**word **". Matches that include trailing/leading space in the source
 * are still found; we wrap the trimmed match so markdown renders correctly.
 */
export function highlightMatches(text, query) {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery || normalizedQuery.length < 2 || !text || typeof text !== 'string') {
    return text;
  }

  const escapedForRegex = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escapedForRegex, 'gi');
  const highlight = (segment) =>
    segment.replace(regex, (match) => '**' + String(match).trim() + '**');

  // Leave inline code, link/image destinations, and existing bold untouched:
  // inserting ** there breaks URLs, shows literal asterisks, or yields ****.
  let result = '';
  let lastIndex = 0;
  PROTECTED_MARKDOWN.lastIndex = 0;
  let m;
  while ((m = PROTECTED_MARKDOWN.exec(text)) !== null) {
    result += highlight(text.slice(lastIndex, m.index)) + m[0];
    lastIndex = m.index + m[0].length;
  }
  return result + highlight(text.slice(lastIndex));
}

/**
 * Decode common HTML entities in text for display.
 */
export function decodeHtmlEntities(text) {
  if (!text) return text;
  // Single pass so an escaped entity like "&amp;lt;" decodes once, to "&lt;".
  return text.replace(/&(amp|lt|gt|quot|#039);/g, (_, name) => HTML_ENTITIES[name]);
}
