/** @file 使用真实 GLB 回归戴盔挂接及摘盔衔接，避免仅测试模拟动作。 */
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Matrix4, Texture, Vector3, type Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { petPerformances } from '../src/features/desktop-pet/model/pet-performances';

/** asset 和 mixer 保留真实骨骼及动作；纹理解码与本次骨骼回归无关。 */
let asset: GLTF;
let mixer: AnimationMixer;
/** head、helmet 是实际模型中的头部与头盔关节。 */
let head: Object3D;
let helmet: Object3D;

beforeAll(async () => {
  /** bytes 是项目实际发布的 GLB，loader 只替换无 GPU 的纹理解码。 */
  const bytes = await readFile('public/assets/pets/ootengu-3d/ootengu.glb');
  const loader = new GLTFLoader().register(() => ({
    name: 'test-texture-placeholder',
    /** 骨骼测试不创建浏览器图片。@returns 空纹理。 */
    loadTexture: async () => new Texture(),
  }));
  asset = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  mixer = new AnimationMixer(asset.scene);
  /** actualHead、actualHelmet 必须来自真实资源，缺失时明确中止回归。 */
  const actualHead = asset.scene.getObjectByName('bip01_head');
  const actualHelmet = asset.scene.getObjectByName('biped_bone144');
  if (!actualHead || !actualHelmet) throw new Error('原版头部或头盔骨骼缺失');
  head = actualHead;
  helmet = actualHelmet;
});

/**
 * 直接采样原版动作，返回头盔相对头部的挂接矩阵。
 * @param frame 三十帧动作中的帧编号。
 * @param name 实际动作名，默认为戴盔互动。
 * @returns 头部局部坐标中的头盔姿态。
 */
function sample(frame: number, name = 'touch_head'): Matrix4 {
  /** clip 是资源内的真实片段，不创建替代动画。 */
  const clip = asset.animations.find((item) => item.name === name);
  if (!clip) throw new Error(`原版动作缺失：${name}`);
  mixer.stopAllAction();
  mixer.setTime(0);
  mixer.clipAction(clip).reset().play();
  mixer.setTime(frame / 30);
  asset.scene.updateMatrixWorld(true);
  return new Matrix4().copy(head.matrixWorld).invert().multiply(helmet.matrixWorld);
}

describe('真实模型的戴盔回放', () => {
  it('原版大天狗动作清单含二十三段完整片段及十一种静态姿势', () => {
    /** names 为正式 GLB 中的真实轨道；plays 为设置中可选的完整片段。 */
    const names = asset.animations.map((clip) => clip.name);
    const plays = petPerformances('ootengu').map((action) => action.id);
    expect(names).toHaveLength(34);
    expect(plays).toHaveLength(23);
    expect(names).toEqual(expect.arrayContaining(plays));
  });

  it('佩戴期间保持头盔尺寸并跟随头部，不再被缩小后移出画面', () => {
    /** worn 为切换前原版佩戴姿态；frames 覆盖消失阶段的开头、中段及后段。 */
    const worn = sample(64);
    const frames = [65, 75, 90, 110, 135, 155, 162];
    for (const frame of frames) {
      /** relative、difference 分别为采样结果和相对原版佩戴姿态的最大偏差。 */
      const relative = sample(frame);
      const difference = Math.max(
        ...relative.elements.map((value, index) => Math.abs(value - worn.elements[index])),
      );
      expect(difference, `第 ${frame} 帧应跟随头部`).toBeLessThan(0.002);
      expect(helmet.getWorldScale(new Vector3()).x).toBeCloseTo(1, 3);
    }
  });

  it('戴上与摘下边界连续，普通待机仍保持手持头盔', () => {
    for (const frame of [64, 170]) {
      sample(frame);
      /** before、after 为相邻帧的头盔世界位置，防止突然从远处跳回。 */
      const before = helmet.getWorldPosition(new Vector3());
      sample(frame + 1);
      const after = helmet.getWorldPosition(new Vector3());
      expect(before.distanceTo(after), `第 ${frame} 帧切换`).toBeLessThan(1);
      expect(helmet.getWorldScale(new Vector3()).x).toBeCloseTo(1, 3);
    }
    sample(0, 'idle');
    expect(
      helmet.getWorldPosition(new Vector3()).distanceTo(head.getWorldPosition(new Vector3())),
    ).toBeGreaterThan(5);
  });
});
