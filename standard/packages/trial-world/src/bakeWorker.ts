/**
 * The bake worker's entry: a worker thread is plain Node with no `@pof-std/*` resolver, so this file
 * installs one and only then imports the worker code (whose imports need it).
 */
import { installResolveHook } from './resolveHook.ts';

installResolveHook();
await import('./bakeWorkerMain.ts');
