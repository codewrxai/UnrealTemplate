import { platformLogo, PLATFORM_NAME } from '../chrome/loading';
import { useUnifiedNavigation } from '../unreal/system/platform';
import { SCENES, USES_MOCK_GAME, sceneUrlOf, type SceneEntry } from '../config/scenes';
import './Home.css'

/**
 * The landing page: the platform mark and one button per listed scene (`src/config/scenes.ts`). A button opens /play
 * with that scene's URL in the navigation state.
 */
function Home() {
  const { navigate } = useUnifiedNavigation();

  /**
   * Opens /play with a listed scene.
   * @param scene The scene to play.
   */
  const playScene = (scene: SceneEntry): void => {
    navigate('/play', { sceneUrl: sceneUrlOf(scene) });
  };

  return (
    <div id="splash">
      <main className="splash-center">
        <img src={platformLogo} className="splash-logo" alt={`${PLATFORM_NAME} logo`} />
        <h1 className="home-title">{PLATFORM_NAME}</h1>
        <nav className="home-scenes" aria-label="Scenes">
          {SCENES.map((scene: SceneEntry) => (
            <button type="button" key={scene.level} className="home-scene-button" onClick={() => playScene(scene)}>
              {scene.name}
            </button>
          ))}
        </nav>
        {USES_MOCK_GAME && <p className="home-note">Mock game: set VITE_SCENE_BASE_URL to play an export.</p>}
      </main>
    </div>
  )
}

export default Home;
