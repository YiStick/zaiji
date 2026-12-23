/** @file 装配已解码的桌宠三维模型：复用 @zaiji/stage3d/core 材质质量、绑定骨骼动画并置中落地。 */
import { applyStageModelQuality, type StageMaterialQuality } from '@zaiji/stage3d/core';
import { Box3, Vector3, type AnimationClip, type Object3D, type Scene } from 'three';
import type { PetCharacter } from '../model/pet-catalog';
import { createPetAnimation, type PetAnimation } from './pet-animation';

/** 模型装配参数。 */
export interface MountPetModelInput {
  readonly model: Object3D;
  readonly animations: AnimationClip[];
  readonly character: PetCharacter;
  readonly quality: StageMaterialQuality;
  readonly scene: Scene;
  readonly onAction: (name: string) => void;
}

/**
 * 对已加载模型应用质量、构建动画控制器并按包围盒置中落地加入场景。
 * @param input 模型、动画、角色与场景参数。
 * @returns 创建好的骨骼动画控制器。
 */
export function mountPetModel({
  model,
  animations,
  character,
  quality,
  scene,
  onAction,
}: MountPetModelInput): PetAnimation {
  applyStageModelQuality(model, quality);
  model.scale.setScalar(character.scale);
  const animation = createPetAnimation(
    model,
    animations,
    onAction,
    character.idleSequence,
    character.interactions,
    character.id,
  );
  model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model, true);
  const center = bounds.getCenter(new Vector3());
  model.position.set(-center.x, -bounds.min.y + (character.floorOffset ?? 0), -center.z);
  model.rotation.y = character.yaw;
  scene.add(model);
  model.updateMatrixWorld(true);
  return animation;
}
