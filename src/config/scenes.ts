import { LEVEL_QUERY_PARAMETER, withLevel } from "../unreal/system/sceneload.ts";
import { underConstructionUrl } from "./underConstruction.ts";

/**
 * The one place scenes are listed. Home opens the first one; `GameManager.RequestScene(sceneUrlOf(entry))` opens another.
 *
 * A scene URL is an Unreal Engine WASM export's `index.html` plus its start level: `<base>?args=/Game/<level>`.
 * - With no settings, the list is the Under Construction starter scene in `public/samples/under-construction/`
 *   (`underConstruction.ts` says where it loads from).
 * - `VITE_SCENE_BASE_URL` points at a served export, for example `http://localhost:8974/index.html`.
 * - `VITE_SCENE_LIST` names its levels: `Name|/Game/Path,Name|/Game/Path`. `.env.firstperson` sets both for an export made
 *   from Unreal's First Person template (`npx vite --mode firstperson`); `.env.testproject` lists the three test levels of
 *   the UnrealToolkit test project's export (`UnrealToolkit/Tools/serve-export.sh`, port 8900; `npx vite --mode testproject`).
 */

/** One scene. */
export interface SceneEntry {
    /** The scene's display name, for example `"Horror"`. */
    name: string;
    /** The start level, for example `"/Game/Variant_Horror/Lvl_Horror"`. */
    level: string;
}

/** The query parameter that names the start level in a scene URL. */
export const SCENE_LEVEL_PARAMETER: string = LEVEL_QUERY_PARAMETER;

/** The starter export's page, in the starter scene's folder. */
const STARTER_EXPORT_PAGE: string = "index.html";

/** The starter export's levels. */
const STARTER_SCENES: SceneEntry[] = [{ name: "Under Construction", level: "/Game/UnderConstruction" }];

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

/** Your export's page from `VITE_SCENE_BASE_URL`, or "" while the starter scene stands in. */
const configuredBaseUrl: string = (import.meta.env.VITE_SCENE_BASE_URL ?? "").trim();

/** True while no export is configured, so the starter scene is the one that plays. */
const USES_STARTER_SCENE: boolean = configuredBaseUrl === "";

/** The listed scenes. */
export const SCENES: SceneEntry[] = USES_STARTER_SCENE ? STARTER_SCENES : parseSceneList(import.meta.env.VITE_SCENE_LIST ?? "");

/**
 * The export page every listed scene starts from, absolute.
 * @returns The configured `VITE_SCENE_BASE_URL`, or the starter export's page.
 */
export function sceneBaseUrl(): string {
    return USES_STARTER_SCENE ? underConstructionUrl(STARTER_EXPORT_PAGE) : configuredBaseUrl;
}

/**
 * The scene URL of a listed scene: the export page with the level parameter.
 * @param scene The scene entry.
 * @returns The absolute scene URL, for example `http://localhost:8974/index.html?args=/Game/Variant_Horror/Lvl_Horror`.
 */
export function sceneUrlOf(scene: SceneEntry): string {
    return withLevel(sceneBaseUrl(), scene.level, window.location.href, SCENE_LEVEL_PARAMETER);
}
