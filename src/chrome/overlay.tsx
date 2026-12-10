"use client";

import { useState } from "react";
import { useUnifiedNavigation } from "../unreal/system/platform";
import GameManager from "../unreal/globals";
import { BridgeMessage } from "../messaging/protocol";
import { SCENES, sceneUrlOf, type SceneEntry } from "../config/scenes";
import "./overlay.css";

/** The request the ping button sends; the game answers `{ pong: true }`. */
const PING_MESSAGE: string = "demo:ping";

/** How long the ping waits for the answer, in milliseconds. */
const PING_TIMEOUT_MILLISECONDS: number = 3000;

/** The reply data of `demo:ping`. */
type PingReply = { pong?: boolean };

/**
 * Tells the game whether it may hold the pointer: not while a React menu is open.
 * @param isWanted True when the game may lock the pointer.
 */
function postPointerLockWanted(isWanted: boolean): void {
  GameManager.EventBus.PostMessage(BridgeMessage.PointerLock, { wanted: isWanted });
}

/**
 * The React overlay over the game frame: a ping button that shows the game's answer, and a menu that lists the scenes
 * and returns Home. Opening the menu posts `bridge:pointer-lock` `{ wanted: false }`, closing it `{ wanted: true }`.
 * Discrete state only (menu open, last ping answer), set on events; no frame loop.
 */
function CustomOverlay() {
  const { navigate } = useUnifiedNavigation();
  const [isMenuOpen, setMenuOpen] = useState<boolean>(false);
  const [pingAnswer, setPingAnswer] = useState<string>("");

  /** Sends `demo:ping` and shows the answer and its round trip when the reply arrives. */
  const sendPing = (): void => {
    const sentAt: number = performance.now();
    GameManager.EventBus.Request<PingReply>(PING_MESSAGE, { sentAt: Date.now() }, PING_TIMEOUT_MILLISECONDS).then(
      (reply: PingReply) => {
        const roundTripMilliseconds: number = Math.round(performance.now() - sentAt);
        setPingAnswer(reply?.pong === true ? `Pong in ${roundTripMilliseconds} ms` : "Unexpected answer");
      },
      () => setPingAnswer("No answer"),
    );
  };

  /**
   * Opens or closes the menu and tells the game whether it may hold the pointer.
   * @param isOpen True to open the menu.
   */
  const setMenu = (isOpen: boolean): void => {
    setMenuOpen(isOpen);
    postPointerLockWanted(!isOpen);
  };

  /**
   * Changes to a listed scene: in place when the bridge is connected, otherwise by remounting the frame.
   * @param scene The scene to open.
   */
  const openScene = (scene: SceneEntry): void => {
    setMenu(false);
    void GameManager.RequestScene(sceneUrlOf(scene)).catch(() => undefined);
  };

  /** Leaves /play: the route unmounts, which removes the frame and disposes the bus. */
  const goHome = (): void => {
    navigate("/");
  };

  return (
    <div className="overlay">
      <div className="overlay-bar">
        <button type="button" className="overlay-button" onClick={sendPing}>Ping</button>
        {pingAnswer !== "" && <span className="overlay-answer" role="status">{pingAnswer}</span>}
        <button type="button" className="overlay-button" aria-expanded={isMenuOpen} onClick={() => setMenu(!isMenuOpen)}>
          {isMenuOpen ? "Close" : "Menu"}
        </button>
      </div>
      {isMenuOpen && (
        <nav className="overlay-menu" aria-label="Game menu">
          <div className="overlay-menu-title">Scenes</div>
          {SCENES.map((scene: SceneEntry) => (
            <button type="button" key={scene.level} className="overlay-menu-item" onClick={() => openScene(scene)}>
              {scene.name}
            </button>
          ))}
          <button type="button" className="overlay-menu-item overlay-menu-home" onClick={goHome}>Home</button>
        </nav>
      )}
    </div>
  );
}

export default CustomOverlay;
