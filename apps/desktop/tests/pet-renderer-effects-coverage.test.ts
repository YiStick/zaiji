/** @file 覆盖笼梦书卷心脏、飞蝶群及不知火孔明灯的三维纯计算特效生命周期与边界分支。 */
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
} from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { createPetBookButterflies } from '../src/features/desktop-pet/renderer/pet-book-butterflies';
import { createPetBookHeart } from '../src/features/desktop-pet/renderer/pet-book-heart';
import { createShiranuiLanterns } from '../src/features/desktop-pet/renderer/pet-shiranui-lanterns';
import { shiranuiLanternCue } from '../src/features/desktop-pet/renderer/pet-shiranui-timeline';

/** 构造带基础材质的最小测试网格，无需 WebGL 上下文。@returns 含 MeshBasicMaterial 的组。 */
function createMeshAsset(): Group {
  const root = new Group();
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ opacity: 1 }));
  root.add(mesh);
  return root;
}

describe('笼梦书卷心脏特效 createPetBookHeart', () => {
  it('覆盖时段显隐、关键帧缩放、动作打断淡出及资源释放', () => {
    const parent = new Group();
    const model = new Group();
    model.scale.setScalar(2);
    model.updateMatrixWorld(true);
    const asset = createMeshAsset();
    const mesh = asset.children[0] as Mesh;
    const material = mesh.material as MeshBasicMaterial;
    const heart = createPetBookHeart(model, asset);
    parent.add(heart.group);

    expect(heart.group.visible).toBe(false);
    expect(material.depthWrite).toBe(false);
    expect(material.depthTest).toBe(false);

    heart.update({ name: 'idle', time: 1, duration: 2, instance: 1, weight: 1 });
    expect(heart.group.visible).toBe(false);

    heart.update({ name: 'book2', time: 5.6, duration: 7, instance: 1, weight: 0.8 });
    expect(heart.group.visible).toBe(true);
    expect(material.opacity).toBeCloseTo(0.8);
    expect(heart.group.scale.x).toBeGreaterThan(0);

    heart.update({ name: 'book2', time: 6.75, duration: 7, instance: 1, weight: 1 });
    expect(heart.group.visible).toBe(true);
    const closingScale = heart.group.scale.x;

    heart.update({ name: 'idle', time: 0.2, duration: 2, instance: 2, weight: 0.5 });
    expect(heart.group.visible).toBe(true);
    expect(material.opacity).toBeCloseTo(0.5);
    expect(heart.group.scale.x).toBeCloseTo(closingScale);

    heart.update({ name: 'idle', time: 0.4, duration: 2, instance: 2, weight: 1 });
    expect(heart.group.visible).toBe(false);

    heart.dispose();
    expect(parent.children).toHaveLength(0);
  });
});

describe('笼梦书卷飞蝶群 createPetBookButterflies', () => {
  it('缺少振翅动画时抛出明确错误', () => {
    const model = new Group();
    const broken = { scene: createMeshAsset(), animations: [] } as unknown as GLTF;
    expect(() => createPetBookButterflies(model, broken)).toThrow('原版飞蝶缺少振翅动作');
  });

  it('按发射时机推进骨骼姿势、支持切换淡出并在释放时清空实例', () => {
    const parent = new Group();
    const model = new Group();
    model.scale.setScalar(1.5);
    model.updateMatrixWorld(true);
    const clip = new AnimationClip('wing', 1, [
      new NumberKeyframeTrack('.scale[0]', [0, 0.5, 1], [1, 1.2, 1]),
    ]);
    const asset = { scene: createMeshAsset(), animations: [clip] } as unknown as GLTF;
    const butterflies = createPetBookButterflies(model, asset);
    parent.add(butterflies.group);

    expect(butterflies.group.children).toHaveLength(15);
    expect(butterflies.update({ name: 'idle', time: 0.5, duration: 2, instance: 1 })).toBe(0);

    const visibleRatio = butterflies.update({
      name: 'book2',
      time: 2.2,
      duration: 7,
      instance: 1,
      weight: 0.9,
    });
    expect(visibleRatio).toBeCloseTo(0.9);
    const visibleCount = butterflies.group.children.filter((item) => item.visible).length;
    expect(visibleCount).toBeGreaterThan(0);

    const fadingRatio = butterflies.update({
      name: 'idle',
      time: 0.1,
      duration: 2,
      instance: 2,
      weight: 0.4,
    });
    expect(fadingRatio).toBeCloseTo(0.9 * 0.6);

    expect(
      butterflies.update({ name: 'idle', time: 0.2, duration: 2, instance: 2, weight: 1 }),
    ).toBe(0);

    butterflies.dispose();
    expect(parent.children).toHaveLength(0);
    expect(butterflies.group.children).toHaveLength(0);
  });
});

describe('不知火孔明灯特效 createShiranuiLanterns', () => {
  it('覆盖发射前隐藏、升灯位移与透明度淡入淡出及释放清理', () => {
    const parent = new Group();
    const source = createMeshAsset();
    const lanterns = createShiranuiLanterns(source, 0.5);
    parent.add(lanterns.group);

    expect(lanterns.group.children).toHaveLength(20);
    lanterns.update(shiranuiLanternCue - 0.1, 1);
    expect(lanterns.group.children.every((child) => !child.visible)).toBe(true);

    lanterns.update(shiranuiLanternCue + 0.5, 0.8);
    const first = lanterns.group.children[0] as Group;
    const firstMat = (first.children[0] as Mesh).material as MeshBasicMaterial;
    expect(first.visible).toBe(true);
    expect(firstMat.opacity).toBeGreaterThan(0);

    lanterns.update(shiranuiLanternCue + 3.8, 1);
    expect(firstMat.opacity).toBeLessThan(1);

    lanterns.update(shiranuiLanternCue + 10, 1);
    expect(lanterns.group.children.every((child) => !child.visible)).toBe(true);

    lanterns.dispose();
    expect(parent.children).toHaveLength(0);
    expect(lanterns.group.children).toHaveLength(0);
  });
});
