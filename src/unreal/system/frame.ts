/**
 * The game frame's attributes, kept in plain TypeScript so the feature tests check them in Node.
 */

/**
 * What the game frame may use. `cross-origin-isolated` lets a cross-origin isolated export (wasm threads need
 * `SharedArrayBuffer`) stay isolated inside this page; the page itself must be isolated too (COOP / COEP in
 * `vite.config.ts`) and the export's server must send `Cross-Origin-Resource-Policy: cross-origin` (Deploy.md §1).
 * `loopback-network; local-network-access` pass on the right to reach `localhost` (a local export server, the editor's
 * bridge) when this page itself runs inside a frame that grants it, as the App Builder preview does.
 */
export const GAME_FRAME_ALLOW: string = "cross-origin-isolated; fullscreen; gamepad; autoplay; loopback-network; local-network-access";

/** The attributes the viewer gives the game frame. */
export interface GameFrameAttributes {
    /** The frame's `src`: the scene URL exactly as given. */
    src: string;
    /** The frame's `allow` list. */
    allow: string;
}

/**
 * The attributes of the frame that runs an Unreal Engine WASM export. The scene URL is passed through unchanged: its query (the start
 * level or scene) belongs to the game page.
 * @param sceneUrl The scene URL.
 * @returns The frame's `src` and `allow`.
 */
export function gameFrameAttributes(sceneUrl: string): GameFrameAttributes {
    return { src: sceneUrl, allow: GAME_FRAME_ALLOW };
}

/** Host names that mean the scene is served from this computer. */
const LOOPBACK_HOST_NAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Whether a URL is served from this computer.
 * @param url An absolute URL.
 * @returns True for `localhost`, `127.0.0.1` and `[::1]`.
 */
function isLoopbackUrl(url: URL): boolean {
    return LOOPBACK_HOST_NAMES.has(url.hostname);
}

/**
 * The one console warning for a game frame that never answered the bridge (D15). It names the page's origin, because a
 * game only answers the origins it was built to allow, and the fix for an older build is to rebuild it allowing this
 * origin. When the scene comes from this computer and the page does not, it also names Chrome's local network
 * permission, which the browser asks for before a public page may reach `localhost`.
 * @param sceneUrl The scene URL, absolute or relative to the page.
 * @param pageUrl The page's own URL (`window.location.href`).
 * @returns The warning text.
 */
export function silentFrameWarning(sceneUrl: string, pageUrl: string): string {
    const page: URL = new URL(pageUrl);
    const scene: URL = new URL(sceneUrl, pageUrl);
    const originAdvice: string =
        `[UnrealTemplate] The game did not answer the bridge from ${page.origin}, so the message bus stays disconnected and the ` +
        `splash was lifted to show the game's own loading. If it was built before this origin was allowed, package it again with this origin in the UnrealToolkit plugin's AllowedOrigins (a Development package), or package it with that plugin if it has none.`;
    if (!isLoopbackUrl(scene) || isLoopbackUrl(page)) return originAdvice;
    return (
        `${originAdvice} The scene is served from this computer (${scene.origin}): if Chrome asked to allow access to ` +
        "devices on your local network, allow it for this site, then reload."
    );
}
