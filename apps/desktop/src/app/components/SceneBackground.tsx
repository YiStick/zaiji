/** @file 将官网无字首屏图片作为全局动态背景，不使用视频或逐帧动图。 */
import { SceneLeaves } from '../background/SceneLeaves';
import { useSceneMotion } from '../background/useSceneMotion';

/**
 * 保持完整原画，以运镜、光雾和独立红叶营造景深；隐藏和减少动态效果时暂停。
 * @returns 不参与交互的背景层。
 */
export function SceneBackground() {
  /** paused 只控制装饰层播放，不参与业务界面交互。 */
  const paused = useSceneMotion();
  return (
    <div className="scene-background" aria-hidden="true" data-paused={paused}>
      <div className="scene-artwork" />
      <div className="scene-mist scene-mist-far" />
      <div className="scene-light" />
      <SceneLeaves />
      <div className="scene-mist scene-mist-near" />
    </div>
  );
}
