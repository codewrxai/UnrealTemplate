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
- `src/config/codewrx.ts` holds the codewrx badge settings (`SHOW_CODEWRX_BADGES`, `REMIX_REPOSITORY_URL`); `src/chrome/codewrx-badge.tsx` (with the pure `codewrx-badge-link.ts` and `codewrx-badge.css`) is rendered by `src/app.tsx` after the routes and shows at the bottom center of every page but `/play`: a slim two-part label, 20 px tall with a 44 px tap area; the "codewrx" part has the platform's color (`PLATFORM_COLOR` in `src/chrome/loading.tsx`). The four badge files are identical in all four starters.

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
- `src/config/scenes.ts`: with no settings, the starter scene; `VITE_SCENE_BASE_URL` (an export's
  `index.html`) and `VITE_SCENE_LIST` (`Name|/Game/Path,...`) for a real export; `.env.firstperson` holds the First
  Person template's three levels on `http://localhost:8974`.

### Chrome

- Splash (`src/chrome/splash.tsx`): follows `OnLoadProgress` (`progress` 0-100, `message`) from the bus, fades out on
  `OnLoadComplete` or the D15 rule; spinner and fade are CSS. Overlay (`src/chrome/overlay.tsx`): Pause (posts `game:pause`), Ping (`demo:ping`
  request, state set on the reply). No frame loop in splash or overlay.

## Conventions  _(current-state — replace/merge)_
_Naming, file/folder organization, script-component patterns, state management,
styling, error handling, testing patterns actually used in this repo._

- Prefer ESM imports throughout. `src/messaging/` and `sceneload.ts` use erasable TypeScript only (no enums,
  namespaces or parameter properties) and import siblings with the `.ts` extension, so Node runs the feature tests on them.
- `protocol.ts` is never edited here alone: it changes in all three multi-platform templates at once.
- React keeps only discrete state (menu open, splash shown, last ping answer); menus and splash run no frame loop.
- The dev server and preview send COOP `same-origin` and COEP `require-corp`, so the page is cross-origin isolated and
  an isolated export can run in its frame. Not `credentialless`, which the other starters send: Safari and every iPhone and
  iPad browser ignore it, and then no Unreal export can start.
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

- **Under Construction Home and shared loading screens (2026-12-22):** the six codewrx starters share one landing page and
  one set of loading screens; only the logo and the starter scene differ.
  - Home (`src/pages/Home.tsx`, `Home.css`) is the same page in all six: the centered platform logo with the
    **PLAY** button (`.splash-play`) under it, which opens the starter scene. Its tile has the platform's
    color (`PLATFORM_COLOR` in `src/chrome/loading.tsx`) and takes the splash orange (`--splash-accent`) under the
    pointer. BabylonJS and Generic, whose own color is that orange, take purple and navy blue. Its click handler is
    the recipe for starting a game (`navigate('/play', …)`), written for this platform. Nothing else is on the page. A game
    replaces it.
  - `src/chrome/splash.css` is byte-identical in all six and styles both the preloader and the splash. Both draw
    `src/assets/platform-logo.svg` with the `.splash-logo-image` rule (180 × 208 artwork, 150 px wide, centered), so the logo does not
    move when the splash takes over. Change the logo's size or place only in that rule.
  - `index.html` links `splash.css` and marks the /play page (`play-route`), so the page has the splash background before
    React draws. The background color is the one part of that look that differs per platform: `--splash-background` in
    `src/chrome/splash-colors.css`, chosen to suit the logo. `splash.css` imports it and the viewer's CSS uses it.
    Here it is near-black, with a violet glow behind the logo (`--splash-glow`, same file).
  - The overlay is below the splash (z-index 1002 and 9999). `src/chrome/overlay.css` is byte-identical in
    all six. Top right: `PLATFORM_NAME` (`src/chrome/loading.tsx`), 5 px from both edges; a game puts its own title there.
    Top left: **Pause / Resume** (posts `game:pause` `{ paused }`) and **Ping** (`demo:ping`), with the answer below.
  - The starter scene behaves the same on every platform: the camera and lights are still, about 60 dust motes drift slowly
    up through the sunlight, `game:pause` freezes them, and `demo:ping` is answered, also while paused.
    The dust is one small mesh whose material moves it on game time, and `game:pause` pauses the game (project `UnderConstruction`, `Scripts/build_scene.py` and `StillSceneGameMode.cpp`).
  - The starter scene is `public/samples/under-construction/`: an Unreal Engine 5.9 web export (Shipping, WebGPU) of the level
    `/Game/UnderConstruction`. Every file name in it is lowercase, because the build refuses uppercase names, and the engine's
    `.wasm` is stored gzip-compressed under a `.gz.` name.
    `src/config/underConstruction.ts` (the same file in all six) builds its URLs. `VITE_UNDER_CONSTRUCTION_URL`, the address of
    a copy of that folder, replaces the local folder. README.md lists the headers such a host must send.
  - The logo is our own drawing of a bladed U in the starters' hexagon, after Unreal Engine's mark. It is not Epic's logo. The violet and magenta
    come from the Unreal Engine 5.9 key art.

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
