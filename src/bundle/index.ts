export const MODULE_NAME = 'bundle' as const;

export {
  buildJsonBundle,
  type JsonBundle,
  type JsonBundleEnvelope,
  type JsonBundleMeta,
  type JsonBundleSource,
} from './json.js';
export { buildMarkdownBundle, EXTRACTED_TEXT_MAX, fenceBlock, fenceInline, type MarkdownBundleMeta } from './markdown.js';
export { fitBlock, isBlank, oneLine, type QuoteFit } from './fence.js';
export {
  buildSearchListMarkdown,
  type SearchListItem,
  type SearchListMeta,
} from './search-list.js';
export { stableStringify, type JsonValue } from './stable-stringify.js';
