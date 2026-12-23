/** @file 骨骼动作挂件同步器（折扇/书卷/纸伞随关联动作自动显隐挂载）。 */
import type { Object3D } from "three";
import type { BonePropBinding } from "../types.ts";

/**
 * 按当前播放动作名称同步挂件在目标骨骼节点上的挂载与显隐状态。
 * @param modelRoot 角色模型根节点。
 * @param bindings 骨骼挂件绑定规则列表。
 * @param propNodes 已加载的挂件节点字典（键为 propId）。
 * @param activeAction 当前激活的骨骼动作名称。
 * @returns 当前处于可见激活态的挂件 ID 列表。
 */
export function syncActionPropsOnBones(
  modelRoot: Object3D,
  bindings: readonly BonePropBinding[],
  propNodes: Readonly<Record<string, Object3D>>,
  activeAction: string,
): string[] {
  const activeIds: string[] = [];

  for (const binding of bindings) {
    const propObj = propNodes[binding.propId];
    if (!propObj) continue;
    const bone = modelRoot.getObjectByName(binding.boneName);
    const shouldShow = binding.triggerActions.includes(activeAction);

    if (shouldShow && bone) {
      if (propObj.parent !== bone) {
        bone.add(propObj);
      }
      propObj.visible = true;
      activeIds.push(binding.propId);
    } else {
      propObj.visible = false;
    }
  }

  return activeIds;
}
