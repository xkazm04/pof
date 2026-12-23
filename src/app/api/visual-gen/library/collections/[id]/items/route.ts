/**
 * POST   /api/visual-gen/library/collections/:id/items  → add an asset ({ assetId })
 * DELETE /api/visual-gen/library/collections/:id/items?assetId=…  → remove an asset
 */

import { NextRequest } from 'next/server';
import { apiSuccess, apiError, withRoute } from '@/lib/api-utils';
import { refuseCrossSite } from '@/app/api/_lib/crossSite';
import { readJsonObject, MALFORMED_BODY_ERROR } from '@/app/api/blender-mcp/_lib/body';
import { getLibraryDb } from '@/lib/visual-gen/library-db-conn';
import { addAssetToCollection, getLibraryAsset, removeAssetFromCollection } from '@/lib/visual-gen/asset-library-db';

interface RouteCtx { params: Promise<{ id: string }> }

export const POST = withRoute(async (request: NextRequest, ctx: RouteCtx) => {
  const denied = refuseCrossSite(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = await readJsonObject(request);
  if (!body) return apiError(MALFORMED_BODY_ERROR, 400);
  const { assetId } = body;
  if (typeof assetId !== 'string' || !assetId) return apiError('assetId is required', 400);
  const db = getLibraryDb();
  let added: boolean;
  try {
    added = addAssetToCollection(db, id, assetId);
  } catch (error) {
    if ((error as { code?: string }).code !== 'SQLITE_CONSTRAINT_FOREIGNKEY') throw error;
    return apiError(getLibraryAsset(db, assetId) ? `Collection not found: ${id}` : `Asset not found: ${assetId}`, 404);
  }
  return apiSuccess({ collectionId: id, assetId, added });
}, 'Failed to add asset to collection');

export const DELETE = withRoute(async (request: NextRequest, ctx: RouteCtx) => {
  const denied = refuseCrossSite(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const assetId = request.nextUrl.searchParams.get('assetId');
  if (!assetId) return apiError('assetId is required', 400);
  const removed = removeAssetFromCollection(getLibraryDb(), id, assetId);
  return apiSuccess({ collectionId: id, assetId, removed });
}, 'Failed to remove asset from collection');
