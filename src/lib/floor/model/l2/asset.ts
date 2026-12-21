/** `FloorL2` kind `asset`: a picture or model of the game's inventory (props, vehicles, HUD, effects, store art, poses). */
import { z } from 'zod';
import { Open, RecordCore } from '../l2Base';

export const AssetSchema = Open({ kind: z.literal('asset'), ...RecordCore });
export type AssetItem = z.infer<typeof AssetSchema>;
