import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import type { RuntimeServerMeta } from './runtimeControlHandler.ts';

export interface ServerPluginContext {
  mode: 'standalone' | 'dev' | 'preview';
  projectRoot: string;
  distDir?: string;
  getHost: () => string;
  getPort: () => number;
  getRuntimeMeta?: () => RuntimeServerMeta;
}

export type HttpPluginHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerPluginContext
) => boolean | Promise<boolean>;

export type WsUpgradePluginHandler = (
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  ctx: ServerPluginContext
) => boolean | void | Promise<boolean | void>;

export interface ServerPlugin {
  id: string;
  name?: string;
  version?: string;
  /** Route phase: 'post-core' (default) runs after core /api/* handlers; 'pre-core' runs before them. */
  phase?: 'pre-core' | 'post-core';
  /** Handle an HTTP request. Return true when the request was handled. */
  handleHttp?: HttpPluginHandler;
  /** Handle a WebSocket HTTP upgrade. Return true when the upgrade was claimed. */
  handleWsUpgrade?: WsUpgradePluginHandler;
  /** Invoked once when the HTTP server instance is available. */
  onServerReady?: (server: HttpServer, ctx: ServerPluginContext) => void | Promise<void>;
  /** Invoked during graceful shutdown. */
  onShutdown?: (reason: string, ctx: ServerPluginContext) => void | Promise<void>;
}

const attachedUpgradeServers = new WeakSet<HttpServer>();

export function normalizeServerPlugins(plugins?: readonly ServerPlugin[]): ServerPlugin[] {
  if (!plugins || plugins.length === 0) return [];
  const byId = new Map<string, ServerPlugin>();
  for (const plugin of plugins) {
    if (!plugin || !plugin.id) continue;
    byId.set(plugin.id, plugin);
  }
  return Array.from(byId.values());
}

export async function dispatchPluginHttp(
  plugins: readonly ServerPlugin[],
  phase: 'pre-core' | 'post-core',
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ServerPluginContext
): Promise<boolean> {
  if (plugins.length === 0) return false;
  for (const plugin of plugins) {
    const pluginPhase = plugin.phase ?? 'post-core';
    if (pluginPhase !== phase || !plugin.handleHttp) continue;
    const handled = await plugin.handleHttp(req, res, ctx);
    if (handled || res.writableEnded) {
      return true;
    }
  }
  return false;
}

export function attachServerPlugins(
  server: HttpServer | null | undefined,
  plugins: readonly ServerPlugin[],
  ctx: ServerPluginContext
): void {
  if (!server || plugins.length === 0) return;

  for (const plugin of plugins) {
    if (!plugin.onServerReady) continue;
    void Promise.resolve(plugin.onServerReady(server, ctx)).catch((err) => {
      console.error(`[Jotbrink] Server plugin "${plugin.id}" onServerReady failed:`, err);
    });
  }

  const wsPlugins = plugins.filter((p) => typeof p.handleWsUpgrade === 'function');
  if (wsPlugins.length === 0 || attachedUpgradeServers.has(server)) return;
  attachedUpgradeServers.add(server);

  server.on('upgrade', (req, socket, head) => {
    void (async () => {
      for (const plugin of wsPlugins) {
        if (socket.destroyed) return;
        try {
          const claimed = await plugin.handleWsUpgrade!(req, socket, head, ctx);
          if (claimed) return;
        } catch (err) {
          console.error(`[Jotbrink] Server plugin "${plugin.id}" handleWsUpgrade failed:`, err);
        }
      }
    })();
  });
}

export async function runPluginShutdownHooks(
  plugins: readonly ServerPlugin[],
  reason: string,
  ctx: ServerPluginContext
): Promise<void> {
  if (plugins.length === 0) return;
  await Promise.allSettled(
    plugins.map(async (plugin) => {
      if (!plugin.onShutdown) return;
      try {
        await plugin.onShutdown(reason, ctx);
      } catch (err) {
        console.error(`[Jotbrink] Server plugin "${plugin.id}" onShutdown failed:`, err);
      }
    })
  );
}
