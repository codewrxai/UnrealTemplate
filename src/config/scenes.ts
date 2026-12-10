import { LEVEL_QUERY_PARAMETER, withLevel } from "../unreal/system/sceneload.ts";

/**
 * The one place scenes are listed. Home shows one button per scene, and the overlay menu lists them too.
 *
 * A scene URL is an Unreal Engine WASM export's `index.html` plus its start level: `<base>?args=/Game/<level>`.
 * - With no settings, the base is the dev mock game (`/mock-game/index.html`, served by `vite-mock-game.ts`) and the list
 *   is its three mock scenes, so the template runs with no Unreal export.
 * - `VITE_SCENE_BASE_URL` points at a served export, for example `http://localhost:8974/index.html`.
 * - `VITE_SCENE_LIST` names its levels: `Name|/Game/Path,Name|/Game/Path`. `.env.firstperson` sets both for an export made
 *   from Unreal's First Person template (`npx vite --mode firstperson`); `.env.testproject` lists the three test levels of
 *   the UnrealToolkit test project's export (`UnrealToolkit/Tools/serve-export.sh`, port 8900; `npx vite --mode testproject`).
 */

/** One scene button. */
export interface SceneEntry {
    /** The button label, for example `"Horror"`. */
    name: string;
    /** The start level, for example `"/Game/Variant_Horror/Lvl_Horror"`. */
    level: string;
}

/** The query parameter that names the start level in a scene URL. */
export const SCENE_LEVEL_PARAMETER: string = LEVEL_QUERY_PARAMETER;

/** The dev mock game's page, relative to the app root. */
const MOCK_GAME_PAGE: string = "mock-game/index.html";

/** The mock game's three scenes (see `dev/mock-game/mock-game.js`). */
const MOCK_SCENES: SceneEntry[] = [
    { name: "Courtyard", level: "/Game/Mock/Lvl_Courtyard" },
    { name: "Cavern", level: "/Game/Mock/Lvl_Cavern" },
    { name: "Skyline", level: "/Game/Mock/Lvl_Skyline" },
];

/** Separates entries in `VITE_SCENE_LIST`. */
const SCENE_LIST_ENTRY_SEPARATOR: string = ",";

/** Separates a name from its level in a `VITE_SCENE_LIST` entry. */
const SCENE_LIST_FIELD_SEPARATOR: string = "|";

/**
 * Reads `VITE_SCENE_LIST` (`Name|/Game/Path,Name|/Game/Path`).
 * @param sceneList The variable's value.
 * @returns The entries; malformed ones are skipped.
 */
function parseSceneList(sceneList: string): SceneEntry[] {
    const entries: SceneEntry[] = [];
    for (const item of sceneList.split(SCENE_LIST_ENTRY_SEPARATOR)) {
        const [name, level] = item.split(SCENE_LIST_FIELD_SEPARATOR).map((field: string) => field.trim());
        if (name == null || name === "" || level == null || level === "") continue;
        entries.push({ name, level });
    }
    return entries;
}

/** The configured export page, or "" for the mock game. */
const configuredBaseUrl: string = (import.meta.env.VITE_SCENE_BASE_URL ?? "").trim();

/** True when the scene buttons open the dev mock game instead of a real export. */
export const USES_MOCK_GAME: boolean = configuredBaseUrl === "";

/** The listed scenes. */
export const SCENES: SceneEntry[] = USES_MOCK_GAME ? MOCK_SCENES : parseSceneList(import.meta.env.VITE_SCENE_LIST ?? "");

/**
 * The export page every listed scene starts from, absolute.
 * @returns The configured `VITE_SCENE_BASE_URL`, or the mock game's page under the app root.
 */
export function sceneBaseUrl(): string {
    if (!USES_MOCK_GAME) return configuredBaseUrl;
    return new URL(MOCK_GAME_PAGE, new URL(import.meta.env.BASE_URL, window.location.href)).href;
}

/**
 * The scene URL of a listed scene: the export page with the level parameter.
 * @param scene The scene entry.
 * @returns The absolute scene URL, for example `http://localhost:8974/index.html?args=/Game/Variant_Horror/Lvl_Horror`.
 */
export function sceneUrlOf(scene: SceneEntry): string {
    return withLevel(sceneBaseUrl(), scene.level, window.location.href, SCENE_LEVEL_PARAMETER);
}
