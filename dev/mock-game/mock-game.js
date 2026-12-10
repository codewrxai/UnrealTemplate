/**
 * The mock game: plays the game side of the bridge contract (`src/messaging/protocol.ts`) with no engine, so the
 * template runs and can be tested without an export. It is shared, unchanged, by UnrealTemplate and UnityTemplate.
 *
 * - Posts `bridge:ready` to its parent (repeated until answered), waits for `bridge:hello`, then posts `OnLoadProgress`
 *   steps and `OnLoadComplete`.
 * - Echoes `test:echo` (data and binary), answers `demo:ping`, honours `bridge:pointer-lock`.
 * - Plays three mock scenes; `bridge:open-level` switches between them and is answered with `bridge:level-changed`.
 * - Its "Next scene" button asks the host for the next scene with a `SceneLoad` message, as a real game would.
 * - The start scene comes from `?args=` (Unreal) or `?scene=` (Unity). `?nobridge=1` never posts `bridge:ready`, like an
 *   export built without the bridge.
 */

/** Tag every bridge message carries. */
const MESSAGE_SOURCE_TAG = "eventbus";

/** Version of the bridge handshake. */
const BRIDGE_PROTOCOL_VERSION = 1;

/** Message names the bridge uses (the same values as `BridgeMessage` in protocol.ts). */
const BridgeMessage = {
    Ready: "bridge:ready",
    Hello: "bridge:hello",
    LoadProgress: "OnLoadProgress",
    LoadComplete: "OnLoadComplete",
    PointerLock: "bridge:pointer-lock",
    OpenLevel: "bridge:open-level",
    LevelChanged: "bridge:level-changed",
};

/** The message that asks the host for another scene. */
const SCENE_LOAD_MESSAGE = "SceneLoad";

/** The demo messages the mock answers. */
const DemoMessage = {
    Echo: "test:echo",
    Ping: "demo:ping",
};

/** How often `bridge:ready` is repeated until the host answers, in milliseconds. */
const READY_RETRY_MILLISECONDS = 500;

/** How many times `bridge:ready` is sent before the mock gives up. */
const READY_MAX_ATTEMPTS = 20;

/** The progress steps of the first load, in percent. */
const START_LOAD_STEPS = [0, 8, 17, 26, 38, 49, 61, 72, 84, 93, 100];

/** The progress steps of a level change, in percent. */
const LEVEL_LOAD_STEPS = [0, 25, 50, 75, 100];

/** The time between two progress steps, in milliseconds. */
const LOAD_STEP_MILLISECONDS = 220;

/** Full turn, in radians. */
const FULL_TURN = Math.PI * 2;

/** Rotation speed of the scene's shapes, in radians per second. */
const SPIN_RADIANS_PER_SECOND = 0.6;

/**
 * The three mock scenes, by key (the level's last path segment, without `Lvl_`, lower case).
 * @type {Record<string, {name: string, sky: [string, string], shape: string, sides: number}>}
 */
const MOCK_SCENES = {
    courtyard: { name: "Courtyard", sky: ["#2b6cb0", "#90cdf4"], shape: "#f6e05e", sides: 4 },
    cavern: { name: "Cavern", sky: ["#1a202c", "#553c9a"], shape: "#68d391", sides: 3 },
    skyline: { name: "Skyline", sky: ["#c05621", "#fbd38d"], shape: "#e53e3e", sides: 6 },
};

/** The scene keys in "Next scene" order. */
const SCENE_ORDER = ["courtyard", "cavern", "skyline"];

/**
 * The key of a level or scene name: `/Game/Mock/Lvl_Cavern` and `Cavern` both give `cavern`.
 * @param {string} level The level path or scene name.
 * @returns {string} The scene key.
 */
function sceneKeyOf(level) {
    const lastSegment = level.split("/").pop() ?? "";
    return lastSegment.replace(/^lvl_/i, "").toLowerCase();
}

/**
 * The origin of the page that embeds the mock, so posts never target `"*"`.
 * @returns {string} The parent's origin, or this page's origin when it cannot be read.
 */
function parentOriginOf() {
    const ancestorOrigins = window.location.ancestorOrigins;
    if (ancestorOrigins != null && ancestorOrigins.length > 0) return ancestorOrigins[0];
    if (document.referrer !== "") return new URL(document.referrer).origin;
    return window.location.origin;
}

/**
 * Checks that a posted value is a bridge envelope.
 * @param {unknown} value The posted value.
 * @returns {boolean} True for a bridge envelope.
 */
function isMessageEnvelope(value) {
    return value != null && typeof value === "object" && value.source === MESSAGE_SOURCE_TAG && typeof value.message === "string";
}

/** The mock game: the bridge's game side, three scenes and a small HUD. */
class MockGame {
    /** @type {string} The only origin the mock posts to and accepts messages from. */
    hostOrigin = parentOriginOf();
    /** @type {URLSearchParams} This page's query. */
    query = new URLSearchParams(window.location.search);
    /** @type {string} The query parameter that names levels: `args` (Unreal) or `scene` (Unity). */
    levelParameter = this.query.has("scene") ? "scene" : "args";
    /** @type {string} The level as the host names it, for example `/Game/Mock/Lvl_Courtyard`. */
    level = this.query.get(this.levelParameter) ?? "/Game/Mock/Lvl_Courtyard";
    /** @type {string} The current scene's key. */
    sceneKey = MOCK_SCENES[sceneKeyOf(this.level)] != null ? sceneKeyOf(this.level) : SCENE_ORDER[0];
    /** @type {boolean} True once the host answered `bridge:ready`. */
    connected = false;
    /** @type {boolean} True while the game may lock the pointer. */
    pointerLockWanted = true;
    /** @type {number} How many times `bridge:ready` was sent. */
    readyAttempts = 0;
    /** @type {ReturnType<typeof setInterval> | null} The `bridge:ready` repeat timer. */
    readyTimer = null;
    /** @type {HTMLCanvasElement} */
    canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("mock-canvas"));
    /** @type {CanvasRenderingContext2D} */
    context = /** @type {CanvasRenderingContext2D} */ (this.canvas.getContext("2d"));
    /** @type {number} The shapes' rotation, in radians. */
    rotation = 0;
    /** @type {number} The previous frame's time stamp, in milliseconds. */
    previousFrameTime = 0;

    /** Starts listening, rendering and (unless `?nobridge=1`) the handshake. */
    start() {
        window.addEventListener("message", (event) => this.handleWindowMessage(event));
        window.addEventListener("keydown", (event) => this.showText("mock-last-key", event.key === " " ? "Space" : event.key));
        window.addEventListener("resize", () => this.resizeCanvas());
        this.canvas.addEventListener("click", () => this.requestPointerLock());
        document.getElementById("mock-next-scene")?.addEventListener("click", () => this.requestNextScene());
        this.resizeCanvas();
        this.showScene();
        requestAnimationFrame((time) => this.renderFrame(time));
        if (this.query.get("nobridge") === "1") {
            this.showText("mock-bridge", "none (no bridge in this build)");
            return;
        }
        this.postReady();
        this.readyTimer = setInterval(() => this.postReady(), READY_RETRY_MILLISECONDS);
    }

    /** Sends `bridge:ready`, until the host answers or the attempts run out. */
    postReady() {
        if (this.connected || this.readyAttempts >= READY_MAX_ATTEMPTS) {
            this.stopReadyTimer();
            return;
        }
        this.readyAttempts += 1;
        this.post(BridgeMessage.Ready, { protocol: BRIDGE_PROTOCOL_VERSION });
    }

    /** Stops repeating `bridge:ready`. */
    stopReadyTimer() {
        if (this.readyTimer == null) return;
        clearInterval(this.readyTimer);
        this.readyTimer = null;
    }

    /**
     * Posts one envelope to the parent at its origin.
     * @param {string} messageName The message name.
     * @param {unknown} [data] The payload.
     * @param {{ replyTo?: number, binary?: ArrayBuffer }} [extra] Reply id and raw bytes (transferred).
     */
    post(messageName, data, extra = {}) {
        const envelope = { source: MESSAGE_SOURCE_TAG, message: messageName };
        if (data !== undefined) envelope.data = data;
        if (extra.replyTo != null) envelope.replyTo = extra.replyTo;
        const transfer = [];
        if (extra.binary != null) {
            envelope.binary = extra.binary;
            transfer.push(extra.binary);
        }
        window.parent.postMessage(envelope, this.hostOrigin, transfer);
    }

    /**
     * Accepts only bridge envelopes from the parent at its origin, then handles them by name.
     * @param {MessageEvent} event The window message.
     */
    handleWindowMessage(event) {
        if (event.source !== window.parent || event.origin !== this.hostOrigin) return;
        if (!isMessageEnvelope(event.data)) return;
        const envelope = event.data;
        switch (envelope.message) {
            case BridgeMessage.Hello:
                this.handleHello(envelope.data);
                break;
            case DemoMessage.Echo:
                this.post(DemoMessage.Echo, envelope.data, { replyTo: envelope.requestId, binary: envelope.binary });
                break;
            case DemoMessage.Ping:
                this.post(DemoMessage.Ping, { pong: true, level: this.level }, { replyTo: envelope.requestId });
                break;
            case BridgeMessage.PointerLock:
                this.handlePointerLock(envelope.data);
                break;
            case BridgeMessage.OpenLevel:
                this.handleOpenLevel(envelope.data);
                break;
            default:
                break;
        }
    }

    /**
     * Completes the handshake and plays the first load.
     * @param {{ protocol?: number, gameMode?: string }} data The hello data.
     */
    handleHello(data) {
        if (this.connected) return;
        this.connected = true;
        this.stopReadyTimer();
        const gameModeText = data?.gameMode ? `, game mode ${data.gameMode}` : "";
        this.showText("mock-bridge", `connected (protocol ${data?.protocol ?? "?"}${gameModeText})`);
        this.playLoad(MOCK_SCENES[this.sceneKey].name, START_LOAD_STEPS, () => this.post(BridgeMessage.LoadComplete));
    }

    /**
     * Follows the host's pointer-lock wish and lets go of the pointer when it is not wanted.
     * @param {{ wanted?: boolean }} data The message data.
     */
    handlePointerLock(data) {
        this.pointerLockWanted = data?.wanted !== false;
        this.showText("mock-pointer-lock", this.pointerLockWanted ? "allowed" : "blocked (menu open)");
        if (!this.pointerLockWanted && document.pointerLockElement != null) document.exitPointerLock();
    }

    /**
     * Opens one of the mock scenes in place and reports it with `bridge:level-changed`.
     * @param {{ level?: string }} data The message data.
     */
    handleOpenLevel(data) {
        const level = data?.level;
        if (typeof level !== "string" || MOCK_SCENES[sceneKeyOf(level)] == null) {
            console.warn(`Mock game: refused to open the unknown level "${level}".`);
            return;
        }
        this.playLoad(MOCK_SCENES[sceneKeyOf(level)].name, LEVEL_LOAD_STEPS, () => {
            this.level = level;
            this.sceneKey = sceneKeyOf(level);
            this.showScene();
            this.post(BridgeMessage.LevelChanged, { level });
        });
    }

    /**
     * Posts `OnLoadProgress` for each step, then calls `onDone`.
     * @param {string} sceneName The name of the scene being loaded, for the status line.
     * @param {number[]} steps Progress values in percent.
     * @param {() => void} onDone Called after the last step.
     */
    playLoad(sceneName, steps, onDone) {
        steps.forEach((progress, index) => {
            setTimeout(() => this.post(BridgeMessage.LoadProgress, { progress, message: `Loading ${sceneName} ${progress}%` }), index * LOAD_STEP_MILLISECONDS);
        });
        setTimeout(onDone, steps.length * LOAD_STEP_MILLISECONDS);
    }

    /** Asks the host for the next mock scene, as a real game asks for another level. */
    requestNextScene() {
        const nextKey = SCENE_ORDER[(SCENE_ORDER.indexOf(this.sceneKey) + 1) % SCENE_ORDER.length];
        const nextName = MOCK_SCENES[nextKey].name;
        const nextLevel = this.levelParameter === "scene" ? nextName : `/Game/Mock/Lvl_${nextName}`;
        if (!this.connected) {
            // No bridge: reload this page with the next level, as an export without the bridge would.
            const url = new URL(window.location.href);
            url.searchParams.set(this.levelParameter, nextLevel);
            window.location.href = url.href;
            return;
        }
        this.post(SCENE_LOAD_MESSAGE, { level: nextLevel });
    }

    /** Locks the pointer to the canvas when the host allows it. */
    requestPointerLock() {
        this.canvas.focus();
        if (!this.pointerLockWanted) return;
        const lockRequest = this.canvas.requestPointerLock();
        if (lockRequest != null && typeof lockRequest.catch === "function") lockRequest.catch(() => undefined);
    }

    /** Shows the current scene's name and level in the HUD. */
    showScene() {
        this.showText("mock-scene-name", MOCK_SCENES[this.sceneKey].name);
        this.showText("mock-level", this.level);
    }

    /**
     * Writes text into a HUD element.
     * @param {string} elementId The element's id.
     * @param {string} text The text.
     */
    showText(elementId, text) {
        const element = document.getElementById(elementId);
        if (element != null && element.textContent !== text) element.textContent = text;
    }

    /** Matches the canvas's pixel size to its shown size. */
    resizeCanvas() {
        const pixelRatio = window.devicePixelRatio || 1;
        this.canvas.width = Math.round(this.canvas.clientWidth * pixelRatio);
        this.canvas.height = Math.round(this.canvas.clientHeight * pixelRatio);
    }

    /**
     * Draws one frame of the current scene: its sky and a ring of turning shapes.
     * @param {number} time The frame's time stamp, in milliseconds.
     */
    renderFrame(time) {
        const deltaSeconds = this.previousFrameTime === 0 ? 0 : (time - this.previousFrameTime) / 1000;
        this.previousFrameTime = time;
        this.rotation = (this.rotation + deltaSeconds * SPIN_RADIANS_PER_SECOND) % FULL_TURN;
        const scene = MOCK_SCENES[this.sceneKey];
        const { width, height } = this.canvas;
        const sky = this.context.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, scene.sky[0]);
        sky.addColorStop(1, scene.sky[1]);
        this.context.fillStyle = sky;
        this.context.fillRect(0, 0, width, height);
        const ringRadius = Math.min(width, height) * 0.28;
        for (let i = 0; i < scene.sides; i++) {
            const angle = this.rotation + (i / scene.sides) * FULL_TURN;
            this.drawPolygon(width / 2 + Math.cos(angle) * ringRadius, height / 2 + Math.sin(angle) * ringRadius, ringRadius * 0.3, scene.sides, -angle, scene.shape);
        }
        requestAnimationFrame((nextTime) => this.renderFrame(nextTime));
    }

    /**
     * Fills a regular polygon.
     * @param {number} centerX Center, in canvas pixels.
     * @param {number} centerY Center, in canvas pixels.
     * @param {number} radius Corner distance, in canvas pixels.
     * @param {number} sides Number of corners (3 or more).
     * @param {number} rotation Rotation, in radians.
     * @param {string} color Fill colour.
     */
    drawPolygon(centerX, centerY, radius, sides, rotation, color) {
        this.context.beginPath();
        for (let i = 0; i < sides; i++) {
            const angle = rotation + (i / sides) * FULL_TURN;
            const x = centerX + Math.cos(angle) * radius;
            const y = centerY + Math.sin(angle) * radius;
            if (i === 0) this.context.moveTo(x, y);
            else this.context.lineTo(x, y);
        }
        this.context.closePath();
        this.context.fillStyle = color;
        this.context.fill();
    }
}

new MockGame().start();
