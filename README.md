# Unreal Engine WASM Starter

The Unreal Engine game platform of the codewrx multi-platform starters. Your game is an **Unreal Engine 5.9+ WASM
export** that runs in an iframe on `/play`; Home, the splash, the overlay and the menus are React. The React code talks
to the game through one message bus with the same API on every game platform (BabylonJS, three.js, Unreal Engine WASM,
Unity WebGL).

## Run it

```bash
npm install
npm run dev            # http://localhost:5173 — Home lists the mock game's three scenes
npm run build          # type-check and build into dist/
npm run lint
```

With no export configured, Home's scene buttons open the **mock game** (`dev/mock-game/`, served at `/mock-game/`): a
plain page that plays the game side of the bridge with no engine, so the template runs and can be tested anywhere.
`/play?scene=/mock-game/index.html?nobridge=1` plays it as an export built without the bridge.

## Play an Unreal export

1. Package the project for the Wasm platform (`RunUAT.sh BuildCookRun -project=<uproject> -platform=Wasm …`, see the
   engine's `Engine/Platforms/Wasm/Docs/GettingStarted.md`). Add the UnrealToolkit plugin
   (https://github.com/codewrxai/UnrealToolkit, copy its `Plugins/UnrealToolkit` into the project's `Plugins/`) to connect the bridge.
2. Serve the stage folder with the engine's server, which sends every header the game needs:

   ```bash
   python3 <UE>/Engine/Platforms/Wasm/Build/Tools/web/serve.py --root <OutputFolder>/Wasm --port 8974
   ```

3. Point the template at it and list its levels (or use a `.env.<mode>` file):

   ```bash
   VITE_SCENE_BASE_URL=http://localhost:8974/index.html \
   VITE_SCENE_LIST="First Person|/Game/FirstPerson/Lvl_FirstPerson,Horror|/Game/Variant_Horror/Lvl_Horror" \
   npm run dev
   ```

   An export made from Unreal's First Person template has three stock levels; `.env.firstperson` lists them:
   `npx vite --mode firstperson`.

### What the hosts must send (Engine/Platforms/Wasm/Docs/Deploy.md §1)

The export runs on wasm threads, which need `SharedArrayBuffer`, which needs a cross-origin isolated page — and inside
an iframe, **both** pages must be isolated:

| Where | Header or attribute |
|---|---|
| This app (`vite.config.ts`, dev and preview; your host in production) | `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless` (or `require-corp`) |
| The frame (`src/unreal/system/viewer.tsx`) | `allow="cross-origin-isolated; fullscreen; gamepad; autoplay"` |
| The export's host, every file | `Cross-Origin-Resource-Policy: cross-origin`, plus COOP / COEP on `index.html` and `sw.js`; byte ranges answered 206; no on-the-fly compression of containers, wasm or scripts; `Content-Type: application/wasm` for `.wasm`; `Cache-Control: no-cache`. On another origin than the page, also `Access-Control-Allow-Origin` and `Access-Control-Expose-Headers: Content-Range` |

Without `Cross-Origin-Resource-Policy: cross-origin` the browser blocks the frame with no message. `serve.py` sends all
of it; the engine ships ready rules for nginx, Apache, IIS, Netlify and Cloudflare in
`Engine/Platforms/Wasm/Build/Tools/deploy/templates/`.

## Scenes

`src/config/scenes.ts` is the one place scenes are listed. A scene URL is the export's `index.html` plus its start level,
`…/index.html?args=/Game/<level>`; Home shows one button per scene and the overlay menu lists them too.

Changing scene (`src/unreal/system/sceneload.ts`):

- **Same export, bridge connected:** the frame stays; the host posts `bridge:open-level` `{ level }` and the splash shows
  until the game posts `bridge:level-changed`.
- **Different export, or no bridge:** the frame is created again with the new URL.

From the game, post `SceneLoad` with `{ level }` or `{ sceneUrl }`; from React code, call
`GameManager.RequestScene(url)`.

## The message bus

`GameManager.EventBus` (`src/unreal/globals.ts`) is a `FrameMessageBus` (`src/messaging/FrameMessageBus.ts`) while a game
is mounted. The contract is `src/messaging/protocol.ts`, identical in every multi-platform template.

```ts
GameManager.EventBus.OnMessage("game:score", (data) => setScore(data as number));
GameManager.EventBus.PostMessage("game:pause", { paused: true });
const reply = await GameManager.EventBus.Request("demo:ping");
```

- Posts go only to the frame's window, with the game's origin (from the scene URL) as the target — never `*` — and only
  messages from that window at that origin are accepted.
- Posts made before the game says `bridge:ready` wait and are sent in order after the host answers `bridge:hello`
  (`{ protocol, gameMode, auxiliaryData }`).
- Binary travels as a transferred `ArrayBuffer`.
- An export without the bridge still plays: when the frame has loaded and the game stays silent for 4 seconds, the React
  splash lifts (the export's own loading screen then shows), the bus stays disconnected and one console warning says so.
- Per-frame HUD values never cross the bridge: the in-game HUD is the game's own UMG; React draws menus and overlays.

The overlay (`src/chrome/overlay.tsx`) shows both directions: **Ping** sends the `demo:ping` request and shows the answer,
and the **Menu** posts `bridge:pointer-lock` `{ wanted: false }` while it is open, so the game releases the mouse.

## Multiplayer

Multiplayer in this template is Unreal's own networking (replication, its online subsystems, or any plugin the Unreal
project builds in). This template has no `server/` folder and no `npm run game-server`: the toolkit's networked game
server, with its Fusion-style `NetworkRunner` sample, belongs to the BabylonJS (AppTemplate), three.js (ThreeTemplate)
and Phaser (PhaserTemplate) starters. Player services — sign-in, saves, leaderboards, the shop and the room hand-over —
still come from the Discord Game Client (`src/config/gameClient.ts`), which the game reaches through the bridge. A
project made from this template before 2026-12-20 may still list `build:server` and `game-server` scripts and
`@codewrx/discord-game-server`: delete them; never recreate a `server/` folder.

## Layout

| Path | What it is |
|---|---|
| `src/unreal/system/viewer.tsx` | `BaseUnrealViewer`: the iframe, its `allow` list and focus |
| `src/unreal/system/unreal.tsx` | `UnrealSceneViewer`: bus, scene changer, splash, frame, overlay |
| `src/unreal/system/sceneload.ts` | Scene change rules (D16) |
| `src/unreal/system/platform.tsx` | Router-agnostic navigation context |
| `src/unreal/globals.ts` | Engine-free `GameManager` |
| `src/unreal/mount.tsx` | SSR-safe mount for other hosts |
| `src/messaging/` | The bridge contract and the frame bus |
| `src/config/scenes.ts` | The scene list |
| `src/chrome/` | Splash, preloader, overlay |
| `dev/mock-game/`, `vite-mock-game.ts` | The mock game and its dev server plugin |

`vite.config.ts` notes: the relative `base` lets a build boot under any serving prefix; the hosted-preview HMR setting
(`wss` on 443) applies only when `REPL_ID` is set or `VITE_HOSTED_PREVIEW=on`.
