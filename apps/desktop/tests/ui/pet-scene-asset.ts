/** @file 为场景生命周期测试建立真实几何体和短动画，不创建 GPU。 */
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
} from 'three';

/** 创建实际几何体和可播放动画。@returns 模型与可检测的资源释放方法。 */
export function createPetTestModel() {
  /** scene、geometry 与 material 是本测试独占的真实资源。 */
  const scene = new Group();
  const geometry = new BoxGeometry(1, 2, 1);
  const material = new MeshBasicMaterial();
  scene.add(new Mesh(geometry, material));
  return {
    scene,
    geometry,
    material,
    animations: [
      'idle',
      'idle2',
      'watch',
      'win',
      'touch_head',
      'born',
      'book',
      'book2',
      'pose',
    ].map(
      (name) =>
        new AnimationClip(name, 0.2, [new NumberKeyframeTrack('.position[x]', [0, 0.2], [0, 1])]),
    ),
  };
}
