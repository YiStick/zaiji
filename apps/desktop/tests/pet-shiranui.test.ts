/** @file 使用实际典藏 GLB 验证骨骼、扇羽网格与日常及触摸动作的可见范围。 */
import { readFile } from 'node:fs/promises';
import {
  AnimationMixer,
  Bone,
  Box3,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  SkinnedMesh,
  Texture,
  Vector3,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { petCharacters } from '../src/features/desktop-pet/model/pet-catalog';
import { petPerformances } from '../src/features/desktop-pet/model/pet-performances';
import { createPetAnimation } from '../src/features/desktop-pet/renderer/pet-animation';
import { createPetButterflies } from '../src/features/desktop-pet/renderer/pet-butterflies';
import { fitPetCamera } from '../src/features/desktop-pet/renderer/pet-layout';

/** asset 保存随客户端发布的真实资源；meshes 收集实际子网格。 */
let asset: GLTF;
const meshes: SkinnedMesh[] = [];

beforeAll(async () => {
  /** bytes 为实际 GLB，loader 只隔离无浏览器环境下的纹理解码。 */
  const bytes = await readFile('public/assets/pets/shiranui-3d/shiranui.glb');
  const loader = new GLTFLoader().register(() => ({
    name: 'test-texture-placeholder',
    /** 本测试验证模型与动作，浏览器负责真实贴图验收。@returns 空纹理。 */
    loadTexture: async () => new Texture(),
  }));
  asset = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  asset.scene.traverse((node) => {
    if (node instanceof SkinnedMesh) meshes.push(node);
  });
});

describe('不知火典藏原版素材', () => {
  it('保留完整高清子网格、扇羽材质和原版动作入口', () => {
    /** bones 统计独立骨骼对象，不按每个子网格重复统计共享骨架。 */
    let bones = 0;
    asset.scene.traverse((node) => {
      if (node instanceof Bone) bones++;
    });
    expect(bones).toBe(271);
    expect(meshes).toHaveLength(11);
    expect(meshes[0].geometry.getAttribute('position').count).toBe(53014);
    expect(meshes.reduce((total, mesh) => total + (mesh.geometry.index?.count ?? 0) / 3, 0)).toBe(
      58719,
    );
    /** names 来自真实 GLB；plays 对照设置实际可访问的完整动作。 */
    const names = asset.animations.map((clip) => clip.name);
    const plays = petPerformances('shiranui').map((action) => action.id);
    expect(names).toHaveLength(41);
    expect(plays).toHaveLength(30);
    expect(names).toEqual(expect.arrayContaining(plays));
    expect(
      meshes.some(
        (mesh) => !Array.isArray(mesh.material) && mesh.material.name === 's1_buzhihuo_01',
      ),
    ).toBe(true);
    for (const clip of asset.animations.filter((item) => plays.some((id) => id === item.name))) {
      expect(clip.duration).toBeGreaterThan(0.5);
      expect(clip.tracks.length).toBeGreaterThan(100);
    }
  });

  it('站立、展扇和触摸中保留可见身体与扇羽，头部确实随原版动作移动', () => {
    /** mixer 推进真实轨道；head 与 points 用于检查实际骨骼位移。 */
    const mixer = new AnimationMixer(asset.scene);
    const head = asset.scene.getObjectByName('bip01_head');
    const points: Vector3[] = [];
    /** 所有动作共用同一固定视锥，预留展开扇羽，不再按动作缩放相机。 */
    const camera = new OrthographicCamera();
    fitPetCamera(camera, 528, 323);
    if (!head) throw new Error('典藏头部骨骼缺失');
    asset.scene.scale.setScalar(petCharacters.shiranui.scale);
    asset.scene.rotation.y = petCharacters.shiranui.yaw;
    for (const name of [
      'idle',
      'book',
      'book2',
      'pose',
      'born',
      'watch',
      'win',
      'touch_head',
      'touch_leg',
    ]) {
      /** clip 必须来自实际资源，不创建测试替代动作。 */
      const clip = asset.animations.find((item) => item.name === name);
      if (!clip) throw new Error(`典藏原版动作缺失：${name}`);
      mixer.stopAllAction();
      mixer.setTime(0);
      mixer.clipAction(clip).reset().setLoop(LoopOnce, 1).play();
      for (const fraction of [0, 0.25, 0.5, 0.75, 0.999]) {
        mixer.setTime(clip.duration * fraction);
        asset.scene.updateMatrixWorld(true);
        /** 子网格共用完整顶点缓冲，采样一次即包含身体和扇羽，避免重复计算十一遍。 */
        const bounds = new Box3().setFromObject(meshes[0], true);
        expect(bounds.isEmpty(), `${name} 的模型仍可见`).toBe(false);
        expect(bounds.getSize(new Vector3()).y).toBeGreaterThan(10);
        expect(bounds.min.x, name).toBeGreaterThan(camera.left);
        expect(bounds.max.x, name).toBeLessThan(camera.right);
        expect(bounds.max.y, name).toBeLessThan(camera.position.y + camera.top);
        expect(bounds.min.y).toBeGreaterThan(-3);
        /** 原版姿态可以弯腰或蹲下，但头部实际世界比例不应改变。 */
        const headScale = head.getWorldScale(new Vector3());
        expect(headScale.x).toBeCloseTo(petCharacters.shiranui.scale, 5);
        expect(headScale.y).toBeCloseTo(petCharacters.shiranui.scale, 5);
        expect(headScale.z).toBeCloseTo(petCharacters.shiranui.scale, 5);
        points.push(head.getWorldPosition(new Vector3()));
      }
    }
    expect(points.some((point) => point.distanceTo(points[0]) > 1)).toBe(true);
    mixer.stopAllAction();
    mixer.uncacheRoot(asset.scene);
  });

  it('舞蹈完整播放后回到待机，手动展示不会被淡出片段提前截断', () => {
    /** player 驱动真实 GLB，duration 使用模型自带时长。 */
    const player = createPetAnimation(
      asset.scene,
      asset.animations,
      () => {},
      petCharacters.shiranui.idleSequence,
      petCharacters.shiranui.interactions,
      'shiranui',
    );
    expect(player.play('book2')).toBe(true);
    const duration = player.state().duration;
    player.update(duration - 0.3);
    expect(player.state().name).toBe('book2');
    player.update(0.2);
    expect(player.state().name).toBe('book2');
    player.update(0.11);
    expect(player.state().name).toBe('idle');
    expect(player.play('unavailable')).toBe(false);
    player.dispose();
  });

  it('技能 4 的起势、中段与收势连续回放后进入待机', () => {
    /** player 与模型使用原版两套骨骼片段转换后的实际时间。 */
    const player = createPetAnimation(
      asset.scene,
      asset.animations,
      () => {},
      ['idle'],
      [],
      'shiranui',
    );
    expect(player.play('skill4_0')).toBe(true);
    for (const name of ['skill4_1', 'skill4_end', 'idle']) {
      player.update(player.state().duration - player.state().time + 0.001);
      expect(player.state().name).toBe(name);
    }
    player.dispose();
  });

  it('飞蝶来自原版蝶饰子网格，更新与释放不会修改主模型或释放共用贴图', () => {
    /** source 是具有已核对蝶饰索引数的主模型网格。 */
    const source = meshes.find((mesh) => mesh.geometry.index?.count === 768);
    if (!source || !(source.material instanceof MeshBasicMaterial) || !source.material.map)
      throw new Error('原版蝶饰材质缺失');
    const original = Array.from(source.geometry.getAttribute('position').array);
    const disposeTexture = vi.spyOn(source.material.map, 'dispose');
    const butterflies = createPetButterflies(asset.scene);
    if (!butterflies) throw new Error('未能创建原版蝶饰飞蝶');
    butterflies.update(1.8, 1, new Vector3(0, 10, 0));
    expect(butterflies.group.children).toHaveLength(8);
    expect(butterflies.group.visible).toBe(true);
    expect(
      butterflies.group.children.every(
        (node) => node instanceof Mesh && node.geometry.getAttribute('position').count === 24,
      ),
    ).toBe(true);
    expect(Array.from(source.geometry.getAttribute('position').array)).toEqual(original);
    butterflies.update(2, 0.12, new Vector3());
    expect(butterflies.group.children.filter((mesh) => mesh.visible)).toHaveLength(2);
    butterflies.dispose();
    expect(disposeTexture).not.toHaveBeenCalled();
    disposeTexture.mockRestore();
  });
});
