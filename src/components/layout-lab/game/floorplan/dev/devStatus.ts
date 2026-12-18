/**
 * Development only (loaded by `useDevStatus` behind a NODE_ENV check): the deep projection snapshot and the preview
 * views, in one module so the page loads them with one dynamic import.
 */
export { deepSnapshot } from './deepFixture';
export { withPreviewViews } from './previewViews';
