/**
 * The decode worker's entry (a module worker). It does nothing but serve decode requests; its first message carries
 * the two codec binaries (see `serveDecodeRequests` and `initDecodeWorker`). Not exported from the package index.
 */
import { serveDecodeRequests, type WorkerLike } from './decodeService.ts';

serveDecodeRequests(self as unknown as WorkerLike);
