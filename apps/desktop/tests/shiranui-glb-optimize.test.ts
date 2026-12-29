/** @file 核对纯核心 glTF 2.0 瘦身工具正反边界及不知火内置 shiranui.glb 结构与零 WASM 约束。 */
import { readFileSync } from 'node:fs';
import { Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { assetHash } from '../tools/asset-files';
import { encodeGlb, packTypedBuffer, parseGlb } from '../tools/glb/binary';
import {
  computeDescendantCounts,
  quantizeQuatTrackI16,
  quantizeUnitQuatI16,
  resampleLinearTrack,
} from '../tools/glb/resample';
import type { GltfRoot } from '../tools/glb/types';
import {
  optimizeGlbBuffer,
  quantizeSkinWeightsU16,
  quantizeUnitUvU16,
} from '../tools/optimize-glb';

/** 构建包含网格、内嵌图、全静息动画与 CUBICSPLINE 动画的最小合法 GLB 夹具。 */
function syntheticGlbFixture(): Buffer {
  const pos = packTypedBuffer([0, 0, 0, 1, 0, 0, 0, 1, 0], 5126);
  const uv = packTypedBuffer([0, 0, 1, 0, 0.5, 1], 5126);
  const weights = packTypedBuffer([0.3333, 0.3333, 0.3334, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0], 5126);
  const times = packTypedBuffer([0, 0.5, 1], 5126);
  const restRot = packTypedBuffer([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], 5126);
  const cubic = packTypedBuffer(new Array(27).fill(0.25), 5126);
  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [pos, uv, weights, times, restRot, cubic, fakePng];
  let off = 0;
  const views = parts.map((buf) => {
    const bv = { buffer: 0, byteOffset: off, byteLength: buf.length };
    off += buf.length;
    return bv;
  });
  const gltf: GltfRoot = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: off }],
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
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 4, componentType: 5126, count: 3, type: 'VEC4' },
      { bufferView: 5, componentType: 5126, count: 9, type: 'VEC3' },
    ],
    nodes: [{ name: 'root', rotation: [0, 0, 0, 1], mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1, WEIGHTS_0: 2 } }] }],
    images: [{ mimeType: 'image/png', bufferView: 6 }],
    animations: [
      {
        name: 'rest_only',
        samplers: [{ input: 3, interpolation: 'LINEAR', output: 4 }],
        channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
      },
      {
        name: 'cubic_keep',
        samplers: [{ input: 3, interpolation: 'CUBICSPLINE', output: 5 }],
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      },
    ],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  return encodeGlb(gltf, Buffer.concat(parts));
}

describe('纯核心 glTF 2.0 GLB 瘦身管线与不知火产物门禁', () => {
  it('内置 shiranui.glb 零 WASM 扩展、紧凑 BufferView、外置贴图与 source.json 哈希一致', () => {
    const raw = readFileSync('public/assets/pets/shiranui-3d/shiranui.glb');
    const sourceMeta = JSON.parse(
      readFileSync('public/assets/pets/shiranui-3d/source.json', 'utf8'),
    ) as { glbSha256: string };
    const { gltf } = parseGlb(raw);
    expect(assetHash(raw)).toBe(sourceMeta.glbSha256);
    expect(raw.length).toBeLessThan(10 * 1024 * 1024);
    expect(gltf.extensionsRequired).toBeUndefined();
    expect(gltf.extensionsUsed ?? []).toEqual(['KHR_materials_unlit']);
    expect((gltf.bufferViews ?? []).length).toBeLessThanOrEqual(16);
    expect((gltf.images ?? []).map((img) => img.uri)).toEqual(['texture-0.png', 'texture-1.png']);
    const attrs = gltf.meshes?.[0].primitives[0].attributes ?? {};
    expect(gltf.accessors?.[attrs.WEIGHTS_0]).toMatchObject({
      componentType: 5123,
      normalized: true,
    });
    expect(gltf.accessors?.[attrs.TEXCOORD_0]).toMatchObject({
      componentType: 5123,
      normalized: true,
    });
    const rotAccs = (gltf.animations ?? []).flatMap((a) =>
      a.channels
        .filter((c) => c.target.path === 'rotation')
        .map((c) => gltf.accessors?.[a.samplers[c.sampler].output]),
    );
    const i16Count = rotAccs.filter((a) => a?.componentType === 5122 && a.normalized).length;
    expect(i16Count).toBeGreaterThan(rotAccs.length * 0.7);
  });

  it('权重与 UV 量化守恒精确和且越界自动回退，位移抽稀锚定场外跳变边界', () => {
    const wBuf = quantizeSkinWeightsU16([[0.3333, 0.3333, 0.3334, 0]])!;
    expect(
      wBuf.readUInt16LE(0) + wBuf.readUInt16LE(2) + wBuf.readUInt16LE(4) + wBuf.readUInt16LE(6),
    ).toBe(65535);
    expect(quantizeSkinWeightsU16([[-0.1, 1.1, 0, 0]])).toBeNull();
    expect(
      quantizeUnitUvU16([
        [0, 0],
        [0.5, 1],
      ]),
    ).not.toBeNull();
    expect(quantizeUnitUvU16([[1.25, 0.5]])).toBeNull();

    const general = quantizeUnitQuatI16([0.5, 0.5, 0.5, 0.5]);
    expect(general.normErr).toBeLessThan(1e-7);
    const axial = [Math.SQRT1_2, Math.SQRT1_2, 0, 0];
    expect(quantizeQuatTrackI16([axial], 1.5e-6)).toBeNull();
    expect(quantizeQuatTrackI16([axial], 5e-5)).not.toBeNull();

    const jumped = resampleLinearTrack(
      [0, 1, 2, 3, 4],
      [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
        [100, 0, 0],
        [100, 0, 0],
      ],
      'translation',
      1e-4,
    );
    expect(jumped.times).toEqual([0, 2, 3, 4]);
    expect(computeDescendantCounts([{ children: [1] }, { children: [2] }, {}])).toEqual([2, 1, 0]);
  });

  it('合成 GLB 保留全静息时长锚点、CUBICSPLINE 与内嵌图，并拒绝非法或稀疏输入', async () => {
    const { output } = optimizeGlbBuffer(syntheticGlbFixture());
    const { gltf } = parseGlb(output);
    expect(gltf.images?.[0].bufferView).toBeTypeOf('number');
    const loader = new GLTFLoader().register(() => ({
      name: 'placeholder',
      loadTexture: async () => new Texture(),
    }));
    const loaded = await loader.parseAsync(new Uint8Array(output).buffer, '');
    const restClip = loaded.animations.find((c) => c.name === 'rest_only');
    const cubicClip = loaded.animations.find((c) => c.name === 'cubic_keep');
    expect(restClip?.duration).toBeCloseTo(1, 5);
    expect(cubicClip?.duration).toBeCloseTo(1, 5);

    expect(() => parseGlb(Buffer.from('not-a-glb'))).toThrow();
    const extBufGlb = encodeGlb(
      { asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: 'ext.bin' }] },
      Buffer.alloc(0),
    );
    expect(() => parseGlb(extBufGlb)).toThrow();
    const sparseGlb = encodeGlb(
      {
        asset: { version: '2.0' },
        buffers: [{ byteLength: 12 }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'VEC3', sparse: {} }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      },
      Buffer.alloc(12),
    );
    expect(() => optimizeGlbBuffer(sparseGlb)).toThrow(/稀疏/);
  });
});
