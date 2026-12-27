/** @file 批次 3 @zaiji/asset-extractor 回归单测：图集 RGBA/像素预算断言、CLI 容错契约、NPK 去重与 GLB 溢出守卫。 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { runExtractorCli, scanNpkFileReadonly } from "../src/cli/index.ts";
import {
  MAX_BATCH_SLICED_PIXELS,
  extractAtlasFrameRgba,
  sliceAtlasFramesWithSharp,
} from "../src/pipeline-2d/atlas-slicer.ts";
import {
  computeGlbTotalLength,
  filterValidAnimationClips,
} from "../src/pipeline-3d/glb-exporter.ts";

describe("@zaiji/asset-extractor 批次 3 图集预算、CLI 容错与 NPK/GLB 边界回归", () => {
  it("拦截 3 通道截断 RGBA 缓冲与超预算批量图集拆帧", async () => {
    expect(() =>
      extractAtlasFrameRgba(Buffer.alloc(12), 2, 2, {
        name: "rgb3.png",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
      }),
    ).toThrow(RangeError);

    const smallPng = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 4,
        background: { r: 10, g: 20, b: 30, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    await expect(
      sliceAtlasFramesWithSharp(smallPng, [
        { name: "huge1", x: 0, y: 0, width: 8192, height: 8192 },
        { name: "huge2", x: 0, y: 0, width: 8192, height: 8192 },
        { name: "overflow", x: 0, y: 0, width: 4, height: 4 },
      ]),
    ).rejects.toThrow(RangeError);
    expect(MAX_BATCH_SLICED_PIXELS).toBe(8192 * 8192 * 2);
  });

  it("CLI 拦截吞标志/0 条目空包覆写并输出 RUNTIME_ERROR JSON，NPK 去重且 GLB 拦截 NaN 与 4GiB 溢出", () => {
    const out: string[] = [];
    expect(
      runExtractorCli(["diff", "--game-dir", "--cache-dir", ".tmp"], (l) =>
        out.push(l),
      ),
    ).toBe(1);
    expect(JSON.parse(out[0]!)).toMatchObject({
      ok: false,
      code: "RUNTIME_ERROR",
    });

    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-cli-empty-"));
    try {
      const gameDir = join(tmp, "game");
      const cacheDir = join(tmp, "cache");
      mkdirSync(gameDir, { recursive: true });
      mkdirSync(cacheDir, { recursive: true });
      const snapPath = join(cacheDir, "index-snapshot.json");
      const historyJson = JSON.stringify([
        { keyHash: "00000001", rawSize: 16, sha256: "a".repeat(64) },
      ]);
      writeFileSync(snapPath, historyJson, "utf8");

      const emptyNpk = Buffer.alloc(24);
      emptyNpk.write("NXPK", 0, "ascii");
      emptyNpk.writeUInt32LE(0, 4);
      emptyNpk.writeUInt32LE(24, 20);
      writeFileSync(join(gameDir, "empty.npk"), emptyNpk);

      const diffLines: string[] = [];
      expect(
        runExtractorCli(
          ["diff", "--game-dir", gameDir, "--cache-dir", cacheDir],
          (l) => diffLines.push(l),
        ),
      ).toBe(1);
      expect(JSON.parse(diffLines[0]!)).toMatchObject({
        ok: false,
        code: "EMPTY_NPK_ENTRIES",
      });
      expect(readFileSync(snapPath, "utf8")).toBe(historyJson);

      const dupHeader = Buffer.alloc(24);
      dupHeader.write("NXPK", 0, "ascii");
      dupHeader.writeUInt32LE(2, 4);
      dupHeader.writeUInt32LE(24, 20);
      const dupTable = Buffer.alloc(56);
      for (const [idx, flag] of [
        [0, 1],
        [1, 3],
      ] as const) {
        const base = idx * 28;
        dupTable.writeUInt32LE(0x88, base);
        dupTable.writeUInt32LE(24, base + 4);
        dupTable.writeUInt32LE(0, base + 8);
        dupTable.writeUInt32LE(64, base + 12);
        dupTable.writeUInt32LE(0x11223344, base + 16);
        dupTable.writeUInt16LE(flag, base + 24);
      }
      const dupPath = join(tmp, "dup.npk");
      writeFileSync(dupPath, Buffer.concat([dupHeader, dupTable]));
      expect(scanNpkFileReadonly(dupPath)).toEqual([
        {
          keyHash: "00000088",
          rawSize: 64,
          sha256: "meta:11223344:0:64:3",
        },
      ]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }

    expect(
      filterValidAnimationClips([
        { name: "nan", frameCount: 10, durationSec: Number.NaN },
        { name: "inf", frameCount: 10, durationSec: Number.POSITIVE_INFINITY },
        { name: "float_frame", frameCount: 4.5, durationSec: 1.0 },
        { name: "valid", frameCount: 24, durationSec: 0.8 },
      ]),
    ).toEqual([{ name: "valid", frameCount: 24, durationSec: 0.8 }]);
    expect(() => computeGlbTotalLength(0xffff_fff0, 64)).toThrow(RangeError);
  });
});
