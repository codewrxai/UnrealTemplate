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
