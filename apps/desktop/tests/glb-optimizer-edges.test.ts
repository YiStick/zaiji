/** @file 核对 GLB 优化器规范边界与正反双测：byteStride、normalized 透传、平滑位移跨度、幂等性与异常阻断。 */
import { readFileSync } from 'node:fs';
import { AnimationClip, Object3D, VectorKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { createPetPoses } from '../src/features/desktop-pet/renderer/pet-animation-pose';
import { encodeGlb, packTypedBuffer, parseGlb, readAccessorTuples } from '../tools/glb/binary';
import { quatClose, resampleLinearTrack } from '../tools/glb/resample';
import type { GltfRoot } from '../tools/glb/types';
import { optimizeGlbBuffer } from '../tools/optimize-glb';

/** 按顺序拼接二进制段并生成一一对应的 BufferView 列表。 */
function buildViews(parts: Buffer[]): {
  bin: Buffer;
  views: { buffer: number; byteOffset: number; byteLength: number }[];
} {
  let off = 0;
  const views = parts.map((buf) => {
    const bv = { buffer: 0, byteOffset: off, byteLength: buf.length };
    off += buf.length;
    return bv;
  });
  return { bin: Buffer.concat(parts), views };
}

describe('GLB 规范边界、幂等性与桌宠契约正反双测', () => {
  it('P0-1/P0-2：混合步长 ARRAY_BUFFER 严守 byteStride 规范，非目标 normalized 属性原样透传', () => {
    const posA = packTypedBuffer([0, 0, 0, 1, 0, 0, 0, 1, 0], 5126);
    const posB = packTypedBuffer([0, 0, 1, 1, 0, 1, 0, 1, 1], 5126);
    const uvUnit = packTypedBuffer([0, 0, 1, 0, 0.5, 1], 5126);
    const uvTiled = packTypedBuffer([0, 0, 2, 0, 1, 2], 5126);
    const colorU8 = packTypedBuffer([0, 128, 255, 255, 255, 0, 0, 255, 0, 255, 0, 255], 5121);
    const rgb3A = packTypedBuffer([10, 20, 30, 40, 50, 60, 70, 80, 90], 5121);
    const rgb3B = packTypedBuffer([11, 21, 31, 41, 51, 61, 71, 81, 91], 5121);
    const { bin, views } = buildViews([posA, posB, uvUnit, uvTiled, colorU8, rgb3A, rgb3B]);
    const gltf: GltfRoot = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: bin.length }],
      bufferViews: views,
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
        {
          bufferView: 1,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 1],
          max: [1, 1, 1],
        },
        { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' },
        { bufferView: 3, componentType: 5126, count: 3, type: 'VEC2' },
        {
          bufferView: 4,
          componentType: 5121,
          normalized: true,
          count: 3,
          type: 'VEC4',
          min: [0, 0, 0, 255],
          max: [255, 255, 255, 255],
        },
        { bufferView: 5, componentType: 5121, normalized: true, count: 3, type: 'VEC3' },
        { bufferView: 6, componentType: 5121, normalized: true, count: 3, type: 'VEC3' },
      ],
      meshes: [
        {
          primitives: [
            { attributes: { POSITION: 0, TEXCOORD_0: 2, COLOR_0: 4, COLOR_1: 5 } },
            { attributes: { POSITION: 1, TEXCOORD_0: 3, COLOR_1: 6 } },
          ],
        },
      ],
    };
    const { output } = optimizeGlbBuffer(encodeGlb(gltf, bin));
    const parsed = parseGlb(output);
    const p0 = parsed.gltf.meshes![0].primitives[0].attributes;
    const p1 = parsed.gltf.meshes![0].primitives[1].attributes;
    const accs = parsed.gltf.accessors!;
    const bvs = parsed.gltf.bufferViews!;

    // 同类型多 POSITION 共享 ARRAY_BUFFER 且显式声明合法 4 字节对齐 byteStride=12。
    expect(accs[p0.POSITION].bufferView).toBe(accs[p1.POSITION].bufferView);
    expect(bvs[accs[p0.POSITION].bufferView!].byteStride).toBe(12);
    // 量化 U16 与平铺 FLOAT32 的 TEXCOORD_0 禁止混桶，各自独立视图。
    expect(accs[p0.TEXCOORD_0].componentType).toBe(5123);
    expect(accs[p1.TEXCOORD_0].componentType).toBe(5126);
    expect(accs[p0.TEXCOORD_0].bufferView).not.toBe(accs[p1.TEXCOORD_0].bufferView);
    // 3 字节非 4 倍数属性独立成桶，严禁写出非法 byteStride=3。
    expect(accs[p0.COLOR_1].bufferView).not.toBe(accs[p1.COLOR_1].bufferView);
    expect(
      bvs.every(
        (bv) => bv.byteStride === undefined || (bv.byteStride >= 4 && bv.byteStride % 4 === 0),
      ),
    ).toBe(true);
    // COLOR_0 原样保留 U8 normalized 及原始整数 min/max，体积不膨胀。
    expect(accs[p0.COLOR_0]).toMatchObject({
      componentType: 5121,
      normalized: true,
      min: [0, 0, 0, 255],
      max: [255, 255, 255, 255],
    });
  });

  it('P0-3/P2-1：平滑长距离平移抽稀单段跨度不超过 48（零误触发桌宠 hiddenJump），quatClose 精确匹配半角公式', () => {
    const times = Array.from({ length: 11 }, (_, i) => i / 10);
    const values = Array.from({ length: 11 }, (_, i) => [i * 10, 0, 0]);
    const resampled = resampleLinearTrack(times, values, 'translation', 1e-4);
    for (let i = 1; i < resampled.values.length; i++) {
      const [a, b] = [resampled.values[i - 1], resampled.values[i]];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).toBeLessThanOrEqual(48);
    }
    const root = new Object3D();
    const bone = new Object3D();
    bone.name = 'prop';
    root.add(bone);
    const clip = new AnimationClip('slide', 1, [
      new VectorKeyframeTrack('prop.position', resampled.times, resampled.values.flat()),
    ]);
    const poses = createPetPoses(root, [clip]);
    poses.draw(clip, 0.5);
    expect(bone.position.x).toBeCloseTo(50, 4);
    poses.dispose();

    const angle = 0.0015;
    const qRot = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
    expect(quatClose([0, 0, 0, 1], qRot, 0.001)).toBe(false);
    expect(quatClose([0, 0, 0, 1], qRot, 0.002)).toBe(true);
  });

  it('P1-1：对已优化 shiranui.glb 重复运行 optimizeGlbBuffer 保持逐字节严格幂等', () => {
    const pass1 = readFileSync('public/assets/pets/shiranui-3d/shiranui.glb');
    const { output: pass2, stats } = optimizeGlbBuffer(pass1);
    expect(stats.animation.prunedRestChannels).toBe(0);
    expect(pass2.equals(pass1)).toBe(true);
  });

  it('P1-2/P1-3：支持非 4 对齐内嵌图、零初始化 Accessor 与 STEP/matrix，并阻断越界图与压缩扩展', () => {
    const img13 = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const tBuf = packTypedBuffer([0, 1], 5126);
    const vBuf = packTypedBuffer([0, 0, 0, 1, 0, 0], 5126);
    const { bin, views } = buildViews([tBuf, vBuf, img13]);
    const gltf: GltfRoot = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: bin.length }],
      bufferViews: views,
      accessors: [
        { componentType: 5126, count: 2, type: 'VEC3' },
        { bufferView: 0, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
        { bufferView: 1, componentType: 5126, count: 2, type: 'VEC3' },
      ],
      nodes: [{ name: 'matNode', matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      images: [{ mimeType: 'image/png', bufferView: 2 }],
      animations: [
        {
          name: 'step_clip',
          samplers: [{ input: 1, interpolation: 'STEP', output: 2, extras: { tag: 's' } }],
          channels: [
            { sampler: 0, target: { node: 0, path: 'translation' }, extras: { tag: 'c' } },
          ],
        },
      ],
    };
    const { output } = optimizeGlbBuffer(encodeGlb(gltf, bin));
    const parsed = parseGlb(output);
    const imgBv = parsed.gltf.bufferViews![parsed.gltf.images![0].bufferView!];
    expect(
      parsed.bin
        .subarray(imgBv.byteOffset ?? 0, (imgBv.byteOffset ?? 0) + imgBv.byteLength)
        .equals(img13),
    ).toBe(true);
    expect(readAccessorTuples(parsed.gltf, parsed.bin, 0).values).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ]);
    expect(parsed.gltf.animations![0].samplers[0].extras).toEqual({ tag: 's' });
    expect(parsed.gltf.animations![0].channels[0].extras).toEqual({ tag: 'c' });

    const oobImg = encodeGlb(
      {
        asset: { version: '2.0' },
        buffers: [{ byteLength: 4 }],
        bufferViews: [{ buffer: 0, byteOffset: 4, byteLength: 20 }],
        images: [{ mimeType: 'image/png', bufferView: 0 }],
      },
      Buffer.alloc(4),
    );
    expect(() => optimizeGlbBuffer(oobImg)).toThrow(/越界/);

    const dracoGlb = encodeGlb(
      { asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression'] },
      Buffer.alloc(0),
    );
    expect(() => optimizeGlbBuffer(dracoGlb)).toThrow(/KHR_draco_mesh_compression/);
  });
});
