/** @file 用蝶步韶华的原版孔明灯网格回放蝶舞升灯与消散。 */
import { Group, Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { shiranuiLanternCue } from './pet-shiranui-timeline';

/** book2_1.sfx 从 fx_idle 标注后发射 1 秒，每秒 20 盏；show_14.sfx 单灯存续 4 秒。 */
const rate = 20;
const lifetime = 4;
const fadeIn = 0.1022;
const fadeOut = 0.7925;

/** @param source 原版 tiandeng 模型和贴图。@param scale 当前角色比例。@returns 背景灯群与回放方法。 */
export function createShiranuiLanterns(source: Object3D, scale: number) {
  /** group 管理同一灯模型的二十个发射实例。 */
  const group = new Group();
  /** materials 按每个发射实例保留独立材质，支持原模型的全部子网格。 */
  const materials: MeshBasicMaterial[][] = [];
  for (let index = 0; index < rate; index++) {
    /** lantern 共享原版几何与贴图，各灯独立计算透明度。 */
    const lantern = source.clone();
    const lanternMaterials: MeshBasicMaterial[] = [];
    lantern.traverse((node) => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshBasicMaterial)) return;
      const material = node.material.clone();
      material.depthWrite = false;
      material.transparent = true;
      node.material = material;
      node.renderOrder = 4;
      lanternMaterials.push(material);
    });
    materials.push(lanternMaterials);
    /** randomScale 用固定样本覆盖原版 0.10–0.45 尺寸范围。 */
    const randomScale = 0.1 + (0.35 * ((index * 13) % rate)) / (rate - 1);
    lantern.scale.setScalar(scale * randomScale);
    lantern.name = 'shiranuiLantern';
    group.add(lantern);
  }
  return {
    group,
    /** @param time 蝶舞当前秒数。@param opacity 背景权重。@returns 无返回值。 */
    update(time: number, opacity: number): void {
      group.children.forEach((lantern, index) => {
        /** age 和 phase 为单盏灯出生后的秒数与寿命进度。 */
        const age = time - shiranuiLanternCue - index / rate;
        const phase = age / lifetime;
        lantern.visible = opacity > 0 && age > 0 && age < lifetime;
        if (!lantern.visible) return;
        /** phaseOffset 在发射器的周向分布内确定本机可复验的灯群位置。 */
        const phaseOffset = index * 2.399963229728653;
        lantern.position.set(
          scale * (Math.cos(phaseOffset) * 20 - age * 1.5),
          scale * (-3.5 + ((index * 7) % rate) * 0.93 + age * 2.8),
          scale * (-24.606319 + Math.sin(phaseOffset) * 8),
        );
        lantern.rotation.set(0, phaseOffset, (Math.PI / 36) * Math.sin(age * Math.PI));
        /** alpha 由原版生命周期的四个透明度关键帧线性插值。 */
        const alpha = opacity * Math.min(phase / fadeIn, (1 - phase) / (1 - fadeOut), 1);
        for (const material of materials[index]) material.opacity = alpha;
      });
    },
    /** 释放实例材质，几何和贴图由场景统一释放。@returns 无返回值。 */
    dispose(): void {
      for (const lanternMaterials of materials) {
        for (const material of lanternMaterials) material.dispose();
      }
      group.removeFromParent();
      group.clear();
    },
  };
}
