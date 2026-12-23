/**
 * UE5 Remote Control HTTP Client
 *
 * Communicates with UE5's Web Remote Control plugin over HTTP.
 * All methods return BridgeRequestResult<T>: a `Result<T, string>` whose failure
 * also carries the transport verdict as fields (kind, reachable, indeterminate, status).
 *
 * UE5 Remote Control API reference:
 *   GET  /remote/info              — server info & version
 *   PUT  /remote/object/property   — read/write object properties
 *   PUT  /remote/object/call       — invoke UFUNCTIONs
 *   PUT  /remote/object/describe   — describe an object's properties
 *   PUT  /remote/search/assets     — search project assets
 *   PUT  /remote/batch             — batch multiple requests
 */

import { UI_TIMEOUTS } from '@/lib/constants';
import { bridgeRequest, type BridgeRequestResult } from '@/lib/ue5-bridge/shared';
import type {
  UE5RemoteControlInfo,
  UE5FunctionCall,
  UE5AssetSearchResult,
  UE5BatchRequest,
  UE5BatchResponse,
} from '@/types/ue5-bridge';

/** Unreal answers `{ Assets: [{ Name, Class, Path }] }`. Null when the reply holds no list. */
function readAssetList(reply: unknown): UE5AssetSearchResult[] | null {
  const { Assets, assets } = (reply ?? {}) as { Assets?: unknown; assets?: unknown };
  const list = Assets ?? assets;
  if (!Array.isArray(list)) return null;
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return (list as Record<string, unknown>[]).map((a) => ({
    assetPath: text(a.Path ?? a.assetPath),
    assetClass: text(a.Class ?? a.assetClass),
    assetName: text(a.Name ?? a.assetName),
  }));
}

// ── Client ──────────────────────────────────────────────────────────────────

export class RemoteControlClient {
  private readonly baseUrl: string;
  private readonly timeout: number;

  constructor(host: string, httpPort: number) {
    this.baseUrl = `http://${host}:${httpPort}`;
    this.timeout = UI_TIMEOUTS.ue5HttpTimeout;
  }

  // ── Core HTTP helper ──────────────────────────────────────────────────────

  private request<T>(
    method: 'GET' | 'PUT' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    emptyBodyOk?: boolean,
  ): Promise<BridgeRequestResult<T>> {
    return bridgeRequest<T>(this.baseUrl, {
      emptyBodyOk,
      method,
      path,
      body,
      timeout: this.timeout,
      label: 'UE5 Remote Control',
      logPrefix: '[UE5-RC]',
    });
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** Ping the Remote Control server and return version info. */
  async ping(): Promise<BridgeRequestResult<UE5RemoteControlInfo>> {
    return this.request<UE5RemoteControlInfo>('GET', '/remote/info');
  }

  /** Read a property value from a UObject. */
  async getProperty(objectPath: string, propertyName: string): Promise<BridgeRequestResult<unknown>> {
    return this.request<unknown>('PUT', '/remote/object/property', {
      objectPath,
      access: 'READ_ACCESS',
      propertyName,
    });
  }

  /** Write a property value on a UObject. Unreal answers an accepted write with 200 and no body. */
  async setProperty(
    objectPath: string,
    propertyName: string,
    value: unknown,
  ): Promise<BridgeRequestResult<unknown>> {
    return this.request<unknown>('PUT', '/remote/object/property', {
      objectPath,
      access: 'WRITE_ACCESS',
      propertyName,
      propertyValue: { [propertyName]: value },
    }, true);
  }

  /** Call a UFUNCTION on a UObject. */
  async callFunction(call: UE5FunctionCall): Promise<BridgeRequestResult<unknown>> {
    return this.request<unknown>('PUT', '/remote/object/call', {
      objectPath: call.objectPath,
      functionName: call.functionName,
      parameters: call.parameters ?? {},
      generateTransaction: true,
    });
  }

  /** Search project assets by query string and optional class filter. */
  async searchAssets(
    query: string,
    className?: string,
  ): Promise<BridgeRequestResult<UE5AssetSearchResult[]>> {
    const body: Record<string, unknown> = { query };
    if (className) {
      body.filter = { classNames: [className] };
    }

    const result = await this.request<unknown>(
      'PUT',
      '/remote/search/assets',
      body,
    );

    if (!result.ok) return result;
    const assets = readAssetList(result.data);
    if (assets) return { ok: true, data: assets };
    return {
      ok: false, kind: 'malformed-body', reachable: true, indeterminate: false, status: 502,
      error: 'UE5 Remote Control answered the asset search without an asset list',
    };
  }

  /** Describe a UObject's exposed properties and functions. */
  async describeObject(objectPath: string): Promise<BridgeRequestResult<unknown>> {
    return this.request<unknown>('PUT', '/remote/object/describe', {
      objectPath,
    });
  }

  /** Execute a batch of Remote Control requests. */
  async batch(batchRequest: UE5BatchRequest): Promise<BridgeRequestResult<UE5BatchResponse>> {
    return this.request<UE5BatchResponse>('PUT', '/remote/batch', batchRequest);
  }

  /**
   * Execute a UE5 console command via Remote Control.
   * Uses KismetSystemLibrary::ExecuteConsoleCommand on the GameWorld.
   */
  async executeConsoleCommand(command: string): Promise<BridgeRequestResult<{ command: string; executed: boolean }>> {
    const result = await this.request<unknown>('PUT', '/remote/object/call', {
      objectPath: '/Script/Engine.Default__KismetSystemLibrary',
      functionName: 'ExecuteConsoleCommand',
      parameters: {
        WorldContextObject: '/Game/Maps',
        Command: command,
      },
    });

    if (!result.ok) return result;
    return { ok: true, data: { command, executed: true } };
  }
}
