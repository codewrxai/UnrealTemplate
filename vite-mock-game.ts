import type { Connect, Plugin } from "vite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Serves the mock game (`dev/mock-game/`) at `/mock-game/` in development, raw and untransformed (no Vite client is
 * injected into it, as none is in a real export), so the template runs with no game export. A build emits the same two
 * files under `mock-game/` when `emitInBuild` is true (no `VITE_SCENE_BASE_URL`), so `vite preview` plays too.
 */

/** The URL path the mock game is served at. */
export const MOCK_GAME_URL_PATH: string = "/mock-game/";

/** The folder that holds the mock game, beside this file. */
const MOCK_GAME_FOLDER: string = join(dirname(fileURLToPath(import.meta.url)), "dev", "mock-game");

/** The files the mock game is made of, with their content types. */
const MOCK_GAME_FILES: Readonly<Record<string, string>> = {
    "index.html": "text/html; charset=utf-8",
    "mock-game.js": "text/javascript; charset=utf-8",
};

/** The file served for the folder URL itself. */
const DEFAULT_FILE: string = "index.html";

/** Options of {@link mockGamePlugin}. */
export interface MockGamePluginOptions {
    /** Emit the mock game into the build output. */
    emitInBuild: boolean;
}

/**
 * The mock game file a request asks for.
 * @param requestUrl The request URL, for example `/mock-game/index.html?args=/Game/Mock/Lvl_Cavern`.
 * @returns The file name, or null when the request is not for the mock game.
 */
export function mockGameFileOf(requestUrl: string | undefined): string | null {
    if (requestUrl == null) return null;
    const path: string = requestUrl.split("?")[0].split("#")[0];
    if (!path.startsWith(MOCK_GAME_URL_PATH)) return null;
    const fileName: string = path.substring(MOCK_GAME_URL_PATH.length) || DEFAULT_FILE;
    // Only the listed files are served: no other path under the folder, and no way out of it.
    return Object.hasOwn(MOCK_GAME_FILES, fileName) ? fileName : null;
}

/**
 * The Vite plugin that serves (and optionally emits) the mock game.
 * @param options Whether the build emits it.
 * @returns The plugin.
 */
export function mockGamePlugin(options: MockGamePluginOptions): Plugin {
    return {
        name: "mock-game",
        configureServer(server) {
            server.middlewares.use((request: Connect.IncomingMessage, response, next) => {
                const fileName: string | null = mockGameFileOf(request.url);
                if (fileName == null) {
                    next();
                    return;
                }
                response.setHeader("Content-Type", MOCK_GAME_FILES[fileName]);
                response.setHeader("Cache-Control", "no-cache");
                // The host page is cross-origin isolated, so its frames must be too.
                response.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
                response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
                response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
                response.end(readFileSync(join(MOCK_GAME_FOLDER, fileName)));
            });
        },
        generateBundle() {
            if (!options.emitInBuild) return;
            for (const fileName of Object.keys(MOCK_GAME_FILES)) {
                this.emitFile({ type: "asset", fileName: `mock-game/${fileName}`, source: readFileSync(join(MOCK_GAME_FOLDER, fileName)) });
            }
        },
    };
}
