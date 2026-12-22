# Project Spec

> **This is the source of truth for the project.** It defines the durable,
> cross-feature architecture, systems, conventions, and decisions. Feature specs
> in `_specs/` are derived **from** and constrained **by** this document.
>
> **Read this before speccing, planning, or executing any feature.** If a request
> conflicts with this spec, flag it before proceeding. When a landed feature
> changes anything below, update this file to match what was built.

---

## Architecture & Module Layout  _(current-state — replace/merge)_
_Top-level structure, entry points, how the app is built and run. How modules are
organized and depend on each other._

- **What this is:** the Unreal Engine game platform of the multi-platform starters (codewrx). The game is an Unreal
  Engine 5.9+ WASM export that runs in an iframe on `/play`; everything around it — Home, the splash, the overlay,
  menus — is React. The page bundles no 3D engine (`vite-engine-chunk-guard.ts` fails a build that does).
- `src/main.tsx` → `src/app.tsx` (router; Home eager, `/play` lazy). `src/routing/router.tsx` renders
  `UnrealSceneViewer` with `key={generation}` and registers the remount hook; `src/routing/adapter.tsx` bridges React
  Router into the navigation context (`src/unreal/system/platform.tsx`).
- `src/unreal/system/viewer.tsx` (`BaseUnrealViewer`) owns the iframe: `src` is the scene URL unchanged,
  `allow="cross-origin-isolated; fullscreen; gamepad; autoplay"`, focus on splash lift. `src/unreal/system/unreal.tsx`
  (`UnrealSceneViewer`) keeps `BabylonSceneViewer`'s props and navigation-state contract, creates the bus and the scene
  changer, and composes `SplashScreen`, the frame and `CustomOverlay`. `src/unreal/globals.ts` is the engine-free
  `GameManager` (`EventBus`, `GlobalState`, `NavigateTo`, `RequestScene`, `PostProgressStatus`); `src/unreal/mount.tsx`
  is an SSR-safe mount.
- `src/messaging/protocol.ts` is the bridge contract, byte-identical in ThreeTemplate, UnrealTemplate and UnityTemplate.
  `src/messaging/FrameMessageBus.ts` is the host side for a game in a frame, identical in UnrealTemplate and UnityTemplate.
- `src/config/scenes.ts` is the one place scenes are listed. `dev/mock-game/` is a plain page that plays the game side
  of the contract; `vite-mock-game.ts` serves it at `/mock-game/` (and emits it in a build with no export configured).
- `src/config/codewrx.ts` holds the codewrx badge settings (`SHOW_CODEWRX_BADGES`, `REMIX_REPOSITORY_URL`); `src/chrome/codewrx-badge.tsx` (with the pure `codewrx-badge-link.ts` and `codewrx-badge.css`) is rendered by `src/app.tsx` after the routes and shows on every page but `/play`. The four badge files are identical in all four starters.

## Game Systems  _(current-state — replace/merge)_
_Each system, its responsibility, and its boundaries (what it owns vs. what it
delegates). One subsection per system._

### Bridge (FrameMessageBus)

- **Owns:** the host side of the message contract. Envelope `{ source: "eventbus", message, data?, binary?, requestId?,
  replyTo? }`; API `OnMessage` / `PostMessage` / `RemoveHandler` / `ResetHandlers` / `Request` / `Dispose`.
- **Rules:** posts go only to the frame's window with the game's origin (from the scene URL), never `*`; inbound
  messages are accepted only from that window at that origin. Posts wait in a queue until `bridge:ready`, which is
  answered with `bridge:hello` `{ protocol: 1, gameMode, auxiliaryData }`; then the queue flushes in order. Binary is
  transferred. A frame that loads and stays silent for 4 s is reported once (D15): the viewer lifts the splash, logs one
  console warning and leaves the bus disconnected; a late `bridge:ready` still connects.
- **Boundaries:** the game side is the UnrealToolkit plugin in the export (or the mock game). Per-frame HUD values never
  cross the bridge; the in-game HUD is the game's own UMG.
- **Multiplayer:** multiplayer is the engine's own networking (Unreal's); there is no `server/` folder or game
  server script, and player services (sign-in, saves, leaderboards, the shop, the room hand-over) reach the game
  through the Discord Game Client over the bridge.

### Scenes (D16)

- A scene URL is an export's `index.html?args=/Game/<level>`. `src/unreal/system/sceneload.ts` (`SceneChanger`):
  a level of the same export with the bridge connected → `bridge:open-level` `{ level }`, wait for
  `bridge:level-changed` (frame kept, splash shown meanwhile); a different export or no bridge → remount with a new
  generation. A game asks for a scene with `SceneLoad` `{ sceneUrl }` or `{ level }`; chrome code uses
  `GameManager.RequestScene(url)`.
- `src/config/scenes.ts`: with no settings, the mock game and its three scenes; `VITE_SCENE_BASE_URL` (an export's
  `index.html`) and `VITE_SCENE_LIST` (`Name|/Game/Path,...`) for a real export; `.env.firstperson` holds the First
  Person template's three levels on `http://localhost:8974`.

### Chrome

- Splash (`src/chrome/splash.tsx`): follows `OnLoadProgress` (`progress` 0-100, `message`) from the bus, fades out on
  `OnLoadComplete` or the D15 rule; spinner and fade are CSS. Overlay (`src/chrome/overlay.tsx`): Ping (`demo:ping`
  request, state set on the reply), Menu (scene list and Home; opening posts `bridge:pointer-lock` `{ wanted: false }`,
  closing `{ wanted: true }`). No frame loop in splash, overlay or menus.

## Conventions  _(current-state — replace/merge)_
_Naming, file/folder organization, script-component patterns, state management,
styling, error handling, testing patterns actually used in this repo._

- Prefer ESM imports throughout. `src/messaging/` and `sceneload.ts` use erasable TypeScript only (no enums,
  namespaces or parameter properties) and import siblings with the `.ts` extension, so Node runs the feature tests on them.
- `protocol.ts` is never edited here alone: it changes in all three multi-platform templates at once.
- React keeps only discrete state (menu open, splash shown, last ping answer); menus and splash run no frame loop.
- The dev server and preview send COOP `same-origin` and COEP `credentialless`, so the page is cross-origin isolated and
  an isolated export can run in its frame.
- Every build output path is lowercase (`vite-lowercase-output.ts`); name new `public/` files in lowercase.
- The codewrx badge lives in `app.tsx`, never in Home: keep it when Home is redesigned, remove it only with `SHOW_CODEWRX_BADGES = false`, and keep the line `export const REMIX_REPOSITORY_URL: string = "…";` in that exact form, because Share writes it before it builds.

## Decisions  _(append-only log)_
_Architectural decisions and their rationale — the "why", so future features don't
relitigate settled choices. Append new entries; supersede rather than delete._

- **Unreal Engine game platform (2026-12-09):** made from AppTemplate with `src/babylon/` replaced by `src/unreal/`, the
  content installer removed (tied to the toolkit runtime) and no engine package. The game runs in an iframe; one
  message contract on every game platform (D3, D4); an export without the bridge still plays (D15); scene changes of
  the same export stay in the frame when the bridge is connected (D16).
- **Hosted HMR (2026-12-09):** the `wss`/443 HMR client setting applies only on a hosted preview (`REPL_ID`, or
  `VITE_HOSTED_PREVIEW=on`); locally it only produced websocket errors in the console.
- **Platform networking (2026-12-20, owner):** the dead `build:server` / `game-server` scripts and the unused
  `@codewrx/discord-game-server` were removed; multiplayer is the engine's own (plan `starter-game-server-setup`
  D5). The toolkit's game server and its Fusion-style networked sample belong to the BabylonJS, three.js and
  Phaser starters.

## Dependencies  _(current-state — replace/merge)_
_Runtime and build dependencies with versions, and why each is here. Nothing new
lands without an entry._

- **React 19, React DOM, React Router 7** — the app and its routes.
- **Vite 8, TypeScript 6, ESLint 10, esbuild** — build, type-check, lint, minify. No 3D engine package: the engine
  runs in the export.

---

## How to update this spec

This file is an initial **seed scaffold**. Sections carry a mode tag in their
heading — follow it exactly when writing back:

- **`(current-state — replace/merge)`** — Architecture, Game Systems, Conventions,
  Dependencies. These describe *what is true now*. On the first real content,
  **remove the seed placeholder** and write the actual content. On later features,
  **merge/replace** so the section keeps matching the shipped code — never leave
  stale text, never let it contradict reality.
- **`(append-only log)`** — Decisions. **Append** a new entry (newest last);
  preserve history. To reverse a past decision, add a new entry that supersedes it
  — do not delete the old one.

Add a new Game System as its own subsection under Game Systems. Record every new
dependency (with version + why) under Dependencies as part of the task that
introduces it.

## How this spec stays true (the spec-driven loop)

- **bt-spec (read down):** reads this file, aligns the feature to it, flags
  conflicts, and records a `spec_impact` classification in the feature spec.
- **bt-plan (read down):** treats this file as a required analysis input; the plan
  must conform. For spec-impacting features it appends an explicit
  **`Update SPEC.md`** task so the write-back is tracked.
- **bt-execute (write up):** reads this file before each task, flags any divergence
  from reality, and runs the `Update SPEC.md` task through the same verifier gate
  as every other task — this file is never allowed to silently drift.
