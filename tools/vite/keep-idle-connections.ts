import { Server } from 'node:http';
import type { Plugin } from 'vite';

/**
 * Stops the dev server of the component tests from closing idle connections.
 *
 * Node closes a connection after about 6 idle seconds. Cypress uses its connections again, and it
 * does not repeat a request that it sends at the moment of the close. In Chrome the spec then fails
 * with "Failed to fetch dynamically imported module" (Vite) or "ChunkLoadError" (webpack).
 *
 * @param server - The HTTP server of the dev server.
 */
export function keepIdleConnections(server: Server): void {
  server.keepAliveTimeout = 0;
}

/**
 * Calls {@link keepIdleConnections} for the dev server of Vite.
 *
 * @returns A Vite plugin without effect on a build.
 */
export function keepIdleViteConnections(): Plugin {
  return {
    name: 'golemui:keep-idle-connections',
    apply: 'serve',
    configureServer({ httpServer }) {
      // Vitest starts Vite without an HTTP server.
      if (httpServer instanceof Server) {
        keepIdleConnections(httpServer);
      }
    },
  };
}
