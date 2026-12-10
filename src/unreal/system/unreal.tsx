"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useUnifiedNavigation, readNavStateStore, updateNavStateStore, type NavigationState } from "./platform";
import BaseUnrealViewer from "./viewer";
import CustomOverlay from "../../chrome/overlay";
import SplashScreen from "../../chrome/splash";
import GameManager from "../globals";
import { FrameMessageBus, originOfSceneUrl } from "../../messaging/FrameMessageBus";
import { BridgeMessage, type MessageData } from "../../messaging/protocol";
import { SCENE_LOAD_MESSAGE, SceneChanger, type SceneLoadRequest } from "./sceneload";

import "./unreal.css";

/** Props of {@link UnrealSceneViewer}: the same as `BabylonSceneViewer`'s on the BabylonJS game platform. */
export declare type SceneViewerProps = {
  /** Fill the page (`true`) or the parent element. */
  fullPage?: boolean;
  /** Game mode name, passed to the game in the `bridge:hello` data. */
  gameMode?: string;
  /** The scene URL: an export's `index.html`, optionally with `?args=/Game/<level>`. */
  sceneUrl?: string;
  /** Kept for parity with the BabylonJS viewer; an Unreal export carries its own code. */
  scriptUrl?: string;
  /** Any JSON value, passed to the game in the `bridge:hello` data. */
  auxiliaryData?: unknown;
  /** Let navigation state (and `?scene=` in development) override the props. */
  allowQueryParams?: boolean;
  /** Show the React overlay over the game. */
  enableCustomOverlay?: boolean;
};

/** The scene the viewer shows, resolved from props, navigation state and (in development) the query string. */
interface ResolvedScene {
  /** The scene URL, or "" for none. */
  sceneUrl: string;
  /** The game mode name, or "". */
  gameMode: string;
  /** The auxiliary data as JSON, or null. */
  auxiliaryData: MessageData;
}

/** Scene names that mean "no scene": the splash shows its idle state and no frame is created. */
const BLANK_SCENE_NAMES: ReadonlySet<string> = new Set(["", "_blank", "blank", "none"]);

/** The development query parameter that opens a scene URL directly: `/play?scene=<url>`. */
const SCENE_QUERY_PARAMETER: string = "scene";

/** The one console warning for a frame with no bridge (D15). */
const NO_BRIDGE_WARNING: string =
  "[UnrealTemplate] The game in the frame sent no bridge:ready, so the message bus stays disconnected and the splash was " +
  "lifted to show the export's own loading. Package the export with the UnrealToolkit plugin to connect it.";

/**
 * Copies a value as plain JSON, so only JSON-safe data crosses the frame boundary.
 * @param value Any value.
 * @returns The JSON copy, or null for undefined or a value JSON cannot hold.
 */
function toMessageData(value: unknown): MessageData {
  if (value === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(value)) as MessageData;
  } catch {
    return null;
  }
}

/**
 * Resolves the scene to show: navigation state (or its sessionStorage copy) over props, and `?scene=` in development.
 * @param props The viewer's props.
 * @param locationState The router location's state.
 * @param search The location's query string.
 * @returns The scene URL, game mode and auxiliary data.
 */
function resolveScene(props: SceneViewerProps, locationState: NavigationState | undefined, search: string): ResolvedScene {
  let sceneUrl: string = props.sceneUrl ?? "";
  let gameMode: string = props.gameMode ?? "";
  let auxiliaryData: unknown = props.auxiliaryData;
  if (props.allowQueryParams === true) {
    const hasLocationState: boolean = locationState?.sceneUrl != null || locationState?.gameMode != null || locationState?.auxiliaryData != null;
    const navigationState: NavigationState | null = hasLocationState ? locationState : readNavStateStore();
    sceneUrl = navigationState?.sceneUrl || sceneUrl;
    gameMode = navigationState?.gameMode || gameMode;
    auxiliaryData = navigationState?.auxiliaryData ?? auxiliaryData;
    if (import.meta.env.DEV) sceneUrl = new URLSearchParams(search).get(SCENE_QUERY_PARAMETER) || sceneUrl;
  }
  if (BLANK_SCENE_NAMES.has(sceneUrl.trim().toLowerCase())) sceneUrl = "";
  return { sceneUrl, gameMode, auxiliaryData: toMessageData(auxiliaryData) };
}

/**
 * The /play viewer for the Unreal Engine game platform: the game frame, the React splash and the React overlay.
 * It creates the {@link FrameMessageBus} for the frame and the scene URL's origin, exposes it as `GameManager.EventBus`,
 * hands the game its game mode and auxiliary data in `bridge:hello`, lifts the splash on `OnLoadComplete` (or when a
 * silent frame shows it has no bridge, D15) and changes scenes by the D16 rules.
 */
function UnrealSceneViewer(props: SceneViewerProps) {
  const { location } = useUnifiedNavigation();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [bus, setBus] = useState<FrameMessageBus | null>(null);
  const [isSplashVisible, setSplashVisible] = useState<boolean>(true);
  const scene: ResolvedScene = useMemo(
    () => resolveScene(props, location.state, location.search),
    // Resolved once per mount: a scene change remounts the viewer (router key) or changes the level in place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const hasScene: boolean = scene.sceneUrl !== "";

  // A layout effect, so the bus listens before the frame's document can post bridge:ready.
  useLayoutEffect(() => {
    const frame: HTMLIFrameElement | null = frameRef.current;
    if (!hasScene || frame == null) return;
    const pageUrl: string = window.location.href;
    let currentSceneUrl: string = new URL(scene.sceneUrl, pageUrl).href;
    const frameBus = new FrameMessageBus({
      frame,
      gameOrigin: originOfSceneUrl(scene.sceneUrl, pageUrl),
      helloData: { gameMode: scene.gameMode, auxiliaryData: scene.auxiliaryData },
      onReadyTimeout: () => {
        console.warn(NO_BRIDGE_WARNING);
        setSplashVisible(false);
      },
    });
    const sceneChanger = new SceneChanger({
      bus: frameBus,
      baseUrl: pageUrl,
      getCurrentSceneUrl: () => currentSceneUrl,
      isBridgeConnected: () => frameBus.IsConnected,
      remount: (sceneUrl: string) => GameManager.RemountScene(sceneUrl),
      onLevelChangeStarted: () => setSplashVisible(true),
      onSceneChanged: (sceneUrl: string) => {
        currentSceneUrl = sceneUrl;
        updateNavStateStore({ sceneUrl });
      },
    });
    const changeScene = (sceneUrl: string): Promise<string> => {
      const change: Promise<string> = sceneChanger.requestScene(sceneUrl);
      change.then(() => setSplashVisible(false), () => setSplashVisible(false));
      return change;
    };
    const handleLoadComplete = (): void => setSplashVisible(false);
    const handleSceneLoad = (request: MessageData): void => {
      const sceneUrl: string | null = sceneChanger.resolveRequest(request as SceneLoadRequest);
      if (sceneUrl != null) void changeScene(sceneUrl);
    };
    frameBus.OnMessage(BridgeMessage.LoadComplete, handleLoadComplete);
    frameBus.OnMessage(SCENE_LOAD_MESSAGE, handleSceneLoad);
    GameManager.EventBus = frameBus;
    GameManager.SetSceneRequestHandler(changeScene);
    setBus(frameBus);
    return () => {
      GameManager.SetSceneRequestHandler(null);
      GameManager.EventBus = null;
      sceneChanger.dispose();
      frameBus.Dispose();
    };
  }, [hasScene, scene]);

  const handleFrameLoad = useCallback((): void => bus?.NotifyFrameLoaded(), [bus]);

  return (
    <div className={props.fullPage ? "page-viewer" : "div-viewer"}>
      <SplashScreen bus={bus} isVisible={isSplashVisible} isIdle={!hasScene} />
      {hasScene && (
        <BaseUnrealViewer
          sceneUrl={scene.sceneUrl}
          frameRef={frameRef}
          isFocused={!isSplashVisible}
          onFrameLoad={handleFrameLoad}
        />
      )}
      {props.enableCustomOverlay && <CustomOverlay />}
    </div>
  );
}

export default UnrealSceneViewer;
