import type { Plugin } from "vite";

/**
 * The Unreal Engine game platform runs its engine inside the game frame, so this template bundles no 3D engine. This
 * guard fails the build when a BabylonJS or three.js module lands in the output anyway (for example through a stray
 * import copied from another template), so the page stays small and engine-free.
 */

/** Module ids of the 3D engine packages the template must never bundle. */
export const ENGINE_MODULE_PATTERN: RegExp = /[\\/]node_modules[\\/](@babylonjs[\\/]|@babylonjs-toolkit[\\/]|babylonjs|three[\\/])/;

/** A bundle output as the guard reads it (rollup / rolldown `OutputChunk` fields; assets have no `moduleIds`). */
export interface IGuardedOutput {
    /** "chunk" or "asset". */
    type: string;
    /** The source module ids bundled into the chunk. */
    moduleIds?: readonly string[];
}

/**
 * Lists the engine modules bundled into the output.
 * @param bundle The build's output files by file name.
 * @returns `<file>: <module id>` for each engine module found; empty when the output is engine-free.
 */
export function findEngineModules(bundle: Readonly<Record<string, IGuardedOutput>>): string[] {
    const found: string[] = [];
    for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== "chunk") continue;
        for (const moduleId of output.moduleIds ?? []) {
            if (ENGINE_MODULE_PATTERN.test(moduleId)) found.push(`${fileName}: ${moduleId}`);
        }
    }
    return found;
}

/**
 * The Vite plugin that fails the build when an engine module is bundled.
 * @returns The plugin.
 */
export function engineFreeGuardPlugin(): Plugin {
    return {
        name: "engine-free-guard",
        apply: "build",
        generateBundle(_options, bundle) {
            const engineModules: string[] = findEngineModules(bundle as unknown as Record<string, IGuardedOutput>);
            if (engineModules.length === 0) return;
            const shown: string = engineModules.slice(0, 12).join("\n  ");
            this.error(`[build] ${engineModules.length} engine module(s) were bundled; this game platform's engine runs in the game frame:\n  ${shown}`);
        },
    };
}
