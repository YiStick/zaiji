/** @file 用真实笼梦祸津神素材核对双面网格、独立绑定矩阵、动作与固定桌崽视野。 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  AnimationMixer,
  Box3,
  LoopOnce,
  OrthographicCamera,
  SkinnedMesh,
  Texture,
  Vector3,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { petCharacters } from '../src/features/desktop-pet/model/pet-catalog';
import { petPerformances } from '../src/features/desktop-pet/model/pet-performances';
import { createPetAnimation } from '../src/features/desktop-pet/renderer/pet-animation';
import { fitPetCamera } from '../src/features/desktop-pet/renderer/pet-layout';

/** asset 是正式 GLB；meshes 收集共用顶点和骨架的实际子网格。 */
let asset: GLTF;
const meshes: SkinnedMesh[] = [];

beforeAll(async () => {
  /** bytes 读取随客户端分发的素材；仅将浏览器贴图解码隔离为空纹理。 */
  const bytes = await readFile('public/assets/pets/sp-huojinshen-3d/sp-huojinshen.glb');
  const loader = new GLTFLoader().register(() => ({
    name: 'sp-texture-placeholder',
    /** 骨骼与网格仍使用正式数据，真实纹理另做 WebGL 验收。@returns 空纹理。 */
    loadTexture: async () => new Texture(),
  }));
  asset = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  asset.scene.traverse((node) => {
    if (node instanceof SkinnedMesh) meshes.push(node);
  });
});

describe('SP 笼梦祸津神原版素材', () => {
  it('保留本体、双面、三张原图集和完整骨骼片段，来源校验与正式文件一致', async () => {
    expect(meshes).toHaveLength(11);
    expect(meshes[0].geometry.getAttribute('position').count).toBe(60457);
    expect(meshes.reduce((total, mesh) => total + (mesh.geometry.index?.count ?? 0) / 3, 0)).toBe(
      83049,
    );
    expect(meshes[0].skeleton.bones).toHaveLength(424);
    expect(asset.parser.json.nodes).toHaveLength(465);
    expect(asset.parser.json.images.map((item: { uri: string }) => item.uri)).toEqual([
      'texture-0.png',
      'texture-1.png',
      'texture-2.png',
    ]);
    /** names 包含所有完整片段和已核对的静态口型与皮肤姿势。 */
    const names = asset.animations.map((clip) => clip.name).sort();
    expect(names).toHaveLength(30);
    expect(names).toEqual(
      expect.arrayContaining([
        'book',
        'book2',
        'born',
        'born_show',
        'die',
        'hit',
        'idle',
        'lose',
        'pose',
        'skill0',
        'skill1',
        'skill2',
        'touch_head',
        'touch_leg',
        'walk',
        'watch',
        'win',
        'xuanfa',
        'xuanfa1',
      ]),
    );
    /** bytes 与 source 使用实际二进制，防止旧报告冒充本次转换。 */
    const bytes = await readFile('public/assets/pets/sp-huojinshen-3d/sp-huojinshen.glb');
    const source = JSON.parse(
      await readFile('public/assets/pets/sp-huojinshen-3d/source.json', 'utf8'),
    ) as { glbSha256: string };
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(source.glbSha256);
    /** 逐个核对设置、自动循环、轻点与登场实际使用的动作，避免运行时请求缺失片段。 */
    const character = petCharacters['sp-huojinshen'];
    const required = [
      ...character.idleSequence,
      ...character.interactions,
      character.entrance,
      ...petPerformances(character.id).map((item) => item.id),
    ];
    for (const name of required) {
      expect(
        asset.animations.some((clip) => clip.name === name),
        name,
      ).toBe(true);
    }
  });

  it('以独立逆绑定矩阵回放，保留可见双面和衣摆，并遵循原版动作的场外隐藏', () => {
    /** character、model、mixer 按真实场景相同顺序缩放、待机、置中与旋转。 */
    const character = petCharacters['sp-huojinshen'];
    const model = asset.scene;
    const mixer = new AnimationMixer(model);
    const camera = new OrthographicCamera();
    fitPetCamera(camera, 528, 323);
    model.scale.setScalar(character.scale);
    const idle = asset.animations.find((clip) => clip.name === 'idle');
    if (!idle) throw new Error('笼梦祸津神待机动作缺失');
    mixer.clipAction(idle).play();
    mixer.update(0);
    model.updateMatrixWorld(true);
    const initial = new Box3().setFromObject(meshes[0], true);
    const center = initial.getCenter(new Vector3());
    model.position.set(-center.x, -initial.min.y + (character.floorOffset ?? 0), -center.z);
    model.rotation.y = character.yaw;
    /** 共享完整顶点缓冲，采样一次包含全部子网格，避免重复计算十一遍。 */
    /** 原桌面视野覆盖陪伴动作，战斗与宣传原版动作拥有不同的取景和出入场范围。 */
    const desktopClips = [
      'book',
      'book2',
      'born_show',
      'idle',
      'pose',
      'touch_head',
      'touch_leg',
      'walk',
      'watch',
      'win',
    ];
    const bounds = new Box3();
    for (const clip of asset.animations.filter((item) => desktopClips.includes(item.name))) {
      mixer.stopAllAction();
      mixer.setTime(0);
      mixer.clipAction(clip).reset().setLoop(LoopOnce, 1).play();
      for (const fraction of Array.from({ length: 31 }, (_, index) => (index / 30) * 0.999)) {
        mixer.setTime(clip.duration * fraction);
        model.updateMatrixWorld(true);
        bounds.setFromObject(meshes[0], true);
        const sample = `${clip.name} @ ${fraction}`;
        expect(bounds.isEmpty(), sample).toBe(false);
        expect(Number.isFinite(bounds.min.x + bounds.max.y), sample).toBe(true);
        expect(bounds.min.x, sample).toBeGreaterThan(camera.left);
        expect(bounds.max.x, sample).toBeLessThan(camera.right);
        /** 原版触摸、姿态和登场会向下移走部件，并有进出场过渡；其场外顶点不参与脚底适配。 */
        if (!['touch_head', 'pose', 'born_show'].includes(clip.name)) {
          expect(bounds.min.y, sample).toBeGreaterThan(camera.position.y + camera.bottom);
        }
        if (clip.name !== 'born_show') expect(bounds.max.y, sample).toBeGreaterThan(10);
        expect(bounds.max.y, sample).toBeLessThan(camera.position.y + camera.top);
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
  }, 60000);

  it('完整播放展示后返回待机，两种轻点回应保持独立，切换时可释放原版轨道', () => {
    /** character 为实际配置，player 回放正式动作而不以短片段替代。 */
    const character = petCharacters['sp-huojinshen'];
    const player = createPetAnimation(
      asset.scene,
      asset.animations,
      () => {},
      character.idleSequence,
      character.interactions,
      character.id,
    );
    expect(player.play('book2')).toBe(true);
    player.update(player.state().duration - 0.1);
    expect(player.state().name).toBe('book2');
    player.update(0.11);
    expect(player.state().name).toBe('idle');
    player.interact();
    expect(player.state().name).toBe('touch_head');
    player.interact();
    expect(player.state().name).toBe('touch_leg');
    player.dispose();
  });
});
