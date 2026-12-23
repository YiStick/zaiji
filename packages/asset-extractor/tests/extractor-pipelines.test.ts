/** @file 验证 @zaiji/asset-extractor 差集比对、sharp 拆帧去重、GLB 封包与本地原子认领服务。 */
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
  deduplicateSpritesByPixelHash,
  sliceAtlasFramesWithSharp,
} from "../src/pipeline-2d/atlas-slicer.ts";
import {
  buildAnimationsManifest,
  packGlbBinary,
} from "../src/pipeline-3d/glb-exporter.ts";
import { createStudioServer } from "../src/server/studio-server.ts";
import { parseClaimCommitPayload } from "../src/shared-schema/extractor-types.ts";

describe("@zaiji/asset-extractor 双模提取管线与原子归档核验", () => {
  it("支持 CLI 增量快照差集计算并拦截非法路径穿越认领参数", () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-ext-diff-"));
    try {
      const args = parseExtractorCliArgs(["diff", "--cache-dir", tmp]);
      expect(args.mode).toBe("diff");
      expect(parseExtractorCliArgs(["audit"]).mode).toBe("audit");
      expect(CONSOLIDATED_EXTRACTOR_PIPELINES.length).toBeGreaterThanOrEqual(5);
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

  it("2D 管线正确拆解旋转帧并按 RGBA 像素哈希去重，3D 管线跳过 2 帧静态口型并按 4 字节对齐封包 GLB", async () => {
    const atlas = await sharp({
      create: {
        width: 16,
        height: 8,
        channels: 4,
        background: { r: 40, g: 90, b: 200, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const sliced = await sliceAtlasFramesWithSharp(atlas, [
      { name: "a.png", x: 0, y: 0, width: 8, height: 8 },
      { name: "dup.png", x: 8, y: 0, width: 8, height: 8 },
      { name: "rot.png", x: 0, y: 0, width: 4, height: 8, rotated: true },
    ]);
    expect(sliced).toHaveLength(3);
    const deduped = deduplicateSpritesByPixelHash(sliced, new Set());
    expect(deduped.map((s) => s.name)).toEqual(["a.png", "rot.png"]);

    const animManifest = buildAnimationsManifest("shiranui", "shikigami", [
      { name: "lip_pose", frameCount: 2, durationSec: 0.06 },
      { name: "idle", frameCount: 60, durationSec: 2.0 },
      { name: "book2", frameCount: 180, durationSec: 6.0 },
    ]);
    expect(animManifest.clips.map((c) => c.name)).toEqual(["idle", "book2"]);

    const glb = packGlbBinary(
      { asset: { version: "2.0" } },
      Buffer.from([1, 2, 3]),
    );
    expect(glb.toString("ascii", 0, 4)).toBe("glTF");
    expect(glb.readUInt32LE(4)).toBe(2);
    expect(glb.length % 4).toBe(0);
    expect(glb.readUInt32LE(8)).toBe(glb.length);
  });

  it("本地受控 BFF 认领接口原子写出目标资产并自动生成中文来源登记表", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-studio-"));
    const sha = "c".repeat(64);
    const server = createStudioServer({
      sprites2d: [
        {
          tempId: "cand-1",
          frameName: "icon_518.png",
          width: 64,
          height: 64,
          pixelSha256: sha,
          previewUrl: "/tmp/cand-1.png",
          sourcePackage: "icon.npk",
        },
      ],
      models3d: [],
      outputRoot: tmp,
      resolveTempBytes: (id) =>
        id === "cand-1" ? Buffer.from([137, 80, 78, 71]) : null,
    });

    await new Promise<void>((resolvePromise) => {
      server.listen(0, "127.0.0.1", () => resolvePromise());
    });

    try {
      const { port } = server.address() as AddressInfo;
      const listRes = await fetch(`http://127.0.0.1:${port}/api/candidates`);
      expect(listRes.status).toBe(200);

      const claimRes = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "2d",
          tempId: "cand-1",
          verifiedGameId: "518",
          displayName: "测试新式神",
          family: "shikigami",
          sourcePackage: "icon.npk",
          sha256: sha,
          extractedDate: "2026-12-04",
        }),
      });
      expect(claimRes.status).toBe(200);
      const docText = readFileSync(
        join(tmp, "shikigami", "资产来源说明.md"),
        "utf8",
      );
      expect(docText).toContain("shikigami/518");
      expect(docText).toContain("测试新式神");
      expect(docText).toContain(sha);
    } finally {
      await new Promise<void>((resolvePromise) =>
        server.close(() => resolvePromise()),
      );
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
