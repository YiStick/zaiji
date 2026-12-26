/** @file 验证 @zaiji/asset-extractor 差集比对、单次解码拆帧去重、GLB 封包与本地原子认领服务。 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  CONSOLIDATED_EXTRACTOR_PIPELINES,
  auditConsolidatedAssets,
  executeSnapshotDiffCommand,
  parseExtractorCliArgs,
} from "../src/cli/index.ts";
import {
  computeImagePixelSha256,
  deduplicateSpritesByPixelHash,
  sliceAtlasFramesWithSharp,
} from "../src/pipeline-2d/atlas-slicer.ts";
import {
  buildAnimationsManifest,
  packGlbBinary,
} from "../src/pipeline-3d/glb-exporter.ts";
import {
  STUDIO_CSRF_HEADER,
  createStudioServer,
} from "../src/server/studio-server.ts";
import { parseClaimCommitPayload } from "../src/shared-schema/extractor-types.ts";

describe("@zaiji/asset-extractor 双模提取管线与原子归档核验", () => {
  it("支持 CLI 增量快照差集计算并拦截非法路径穿越认领参数", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-ext-diff-"));
    try {
      expect(parseExtractorCliArgs(["diff", "--cache-dir", tmp]).mode).toBe(
        "diff",
      );
      expect(parseExtractorCliArgs(["audit"]).mode).toBe("audit");
      expect(auditConsolidatedAssets(tmp).registeredPipelineCount).toBe(
        CONSOLIDATED_EXTRACTOR_PIPELINES.length,
      );
      const first = executeSnapshotDiffCommand(tmp, [
        { keyHash: "k1", rawSize: 100, sha256: "a".repeat(64) },
      ]);
      expect(first.added).toHaveLength(1);
      const second = executeSnapshotDiffCommand(tmp, [
        { keyHash: "k1", rawSize: 100, sha256: "a".repeat(64) },
        { keyHash: "k2", rawSize: 240, sha256: "b".repeat(64) },
      ]);
      expect(second.unchangedCount).toBe(1);
      expect(second.added.map((x) => x.keyHash)).toEqual(["k2"]);
      expect(
        parseClaimCommitPayload({
          kind: "2d",
          tempId: "t1",
          verifiedGameId: "../hack",
          displayName: "非法",
          family: "souls",
          sourcePackage: "ui.npk",
          sha256: "a".repeat(64),
          extractedDate: "2026-12-04",
        }),
      ).toBeNull();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("2D 单次解码还原非对称旋转帧并去重，3D 过滤静态口型并对齐封包 GLB", async () => {
    const rawPixels = Buffer.alloc(4 * 3 * 4);
    for (let i = 0; i < 12; i += 1) {
      rawPixels[i * 4] = i * 17;
      rawPixels[i * 4 + 1] = 255 - i * 13;
      rawPixels[i * 4 + 2] = (i * 53) % 256;
      rawPixels[i * 4 + 3] = 255;
    }
    const asymAtlas = await sharp(rawPixels, {
      raw: { width: 4, height: 3, channels: 4 },
    })
      .png()
      .toBuffer();
    const expectedRotPng = await sharp(asymAtlas)
      .extract({ left: 1, top: 0, width: 2, height: 3 })
      .rotate(-90)
      .png()
      .toBuffer();
    const expectedRotSha = await computeImagePixelSha256(expectedRotPng);
    const [rotFrame] = await sliceAtlasFramesWithSharp(asymAtlas, [
      { name: "asym_rot.png", x: 1, y: 0, width: 3, height: 2, rotated: true },
    ]);
    expect(rotFrame!.pixelSha256).toBe(expectedRotSha);
    expect(await computeImagePixelSha256(rotFrame!.pngBuffer)).toBe(
      expectedRotSha,
    );
    expect(await sliceAtlasFramesWithSharp(asymAtlas, [])).toEqual([]);

    const solidAtlas = await sharp({
      create: {
        width: 16,
        height: 8,
        channels: 4,
        background: { r: 40, g: 90, b: 200, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const sliced = await sliceAtlasFramesWithSharp(solidAtlas, [
      { name: "a.png", x: 0, y: 0, width: 8, height: 8 },
      { name: "dup.png", x: 8, y: 0, width: 8, height: 8 },
      { name: "rot.png", x: 0, y: 0, width: 4, height: 8, rotated: true },
      { name: "b1.png", x: 0, y: 0, width: 2, height: 2 },
      { name: "b2.png", x: 2, y: 0, width: 2, height: 2 },
    ]);
    expect(
      deduplicateSpritesByPixelHash(sliced, new Set()).map((s) => s.name),
    ).toEqual(["a.png", "rot.png", "b1.png"]);

    const animManifest = buildAnimationsManifest("shiranui", "shikigami", [
      { name: "lip_pose", frameCount: 2, durationSec: 0.06 },
      { name: "idle", frameCount: 60, durationSec: 2.0 },
    ]);
    expect(animManifest.clips.map((c) => c.name)).toEqual(["idle"]);
    const glb = packGlbBinary(
      { asset: { version: "2.0" } },
      Buffer.from([1, 2, 3]),
    );
    expect(glb.readUInt32LE(8)).toBe(glb.length);
  });

  it("本地受控 BFF 认领接口核验 2D RGBA 像素哈希、同源令牌并原子写出来源登记表", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-studio-"));
    const spritePng = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 4,
        background: { r: 12, g: 140, b: 220, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const pixelSha = await computeImagePixelSha256(spritePng);
    const server = createStudioServer({
      sprites2d: [
        {
          tempId: "cand-1",
          frameName: "icon_518.png",
          width: 4,
          height: 4,
          pixelSha256: pixelSha,
          previewUrl: "/tmp/cand-1.png",
          sourcePackage: "icon.npk",
        },
      ],
      models3d: [],
      outputRoot: tmp,
      resolveTempBytes: (id) => (id === "cand-1" ? spritePng : null),
    });
    await new Promise<void>((res) =>
      server.listen(0, "127.0.0.1", () => res()),
    );
    try {
      const { port } = server.address() as AddressInfo;
      const listRes = await fetch(`http://127.0.0.1:${port}/api/candidates`);
      const token = listRes.headers.get(STUDIO_CSRF_HEADER)!;
      const claimRes = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [STUDIO_CSRF_HEADER]: token,
        },
        body: JSON.stringify({
          kind: "2d",
          tempId: "cand-1",
          verifiedGameId: "518",
          displayName: "测试新式神",
          family: "shikigami",
          sourcePackage: "icon.npk",
          sha256: pixelSha,
          extractedDate: "2026-12-04",
        }),
      });
      expect(claimRes.status).toBe(200);
      expect(
        readFileSync(join(tmp, "shikigami", "资产来源说明.md"), "utf8"),
      ).toContain("shikigami/518");
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
