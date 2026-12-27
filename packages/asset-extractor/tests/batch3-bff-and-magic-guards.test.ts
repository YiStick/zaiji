/** @file 批次 3 @zaiji/asset-extractor 回归单测：Socket 回环/IPv6 守卫、通配监听熔断、魔数/真文件哈希与联接防逃逸。 */
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { computeImagePixelSha256 } from "../src/pipeline-2d/atlas-slicer.ts";
import {
  hasValidAssetMagicBytes,
  verifyClaimContentHash,
} from "../src/server/studio-claim-commit.ts";
import {
  commitClaimedAssetAtomically,
  createStudioServer,
  isTrustedLoopbackRequest,
} from "../src/server/studio-server.ts";

describe("@zaiji/asset-extractor 批次 3 BFF 回环守卫与归档魔数/联接核验", () => {
  it("强制核验 Socket remoteAddress 回环地址、兼容 IPv6 [::1] 并主动拦截 0.0.0.0 通配监听", async () => {
    const spoofedLan = {
      socket: { remoteAddress: "192.168.1.25" },
      headers: { host: "127.0.0.1:5173" },
    } as unknown as IncomingMessage;
    expect(isTrustedLoopbackRequest(spoofedLan)).toBe(false);

    const ipv6Ok = {
      socket: { remoteAddress: "::1" },
      headers: {
        host: "[::1]:5173",
        origin: "http://[::1]:5173",
        "sec-fetch-site": "same-origin",
      },
    } as unknown as IncomingMessage;
    expect(isTrustedLoopbackRequest(ipv6Ok)).toBe(true);

    const server = createStudioServer({
      sprites2d: [],
      models3d: [],
      outputRoot: ".",
      resolveTempBytes: () => null,
    });
    await expect(
      new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "0.0.0.0", () => resolve());
      }),
    ).rejects.toThrow("拒绝在非回环通配地址监听");
  });

  it("拦截伪造魔数文件与联接目录逃逸，并在来源登记表写入真实磁盘 PNG 文件 SHA-256", async () => {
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

    const fakeBytes = Buffer.from("not-a-real-png-or-glb-binary");
    const fakeSha = createHash("sha256").update(fakeBytes).digest("hex");
    expect(hasValidAssetMagicBytes("2d", fakeBytes)).toBe(false);
    expect(hasValidAssetMagicBytes("3d", fakeBytes)).toBe(false);
    expect(
      await verifyClaimContentHash(
        {
          kind: "2d",
          tempId: "t1",
          verifiedGameId: "101",
          displayName: "伪图",
          family: "souls",
          sourcePackage: "ui.npk",
          sha256: fakeSha,
          extractedDate: "2026-12-27",
        },
        fakeBytes,
      ),
    ).toBe(false);

    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-magic-"));
    try {
      expect(() =>
        commitClaimedAssetAtomically(
          tmp,
          {
            kind: "2d",
            tempId: "t1",
            verifiedGameId: "101",
            displayName: "伪图",
            family: "souls",
            sourcePackage: "ui.npk",
            sha256: fakeSha,
            extractedDate: "2026-12-27",
          },
          fakeBytes,
        ),
      ).toThrow("魔数校验未通过");

      const pixelSha = await computeImagePixelSha256(smallPng);
      const diskPngSha = createHash("sha256").update(smallPng).digest("hex");
      expect(pixelSha).not.toBe(diskPngSha);
      const saved = commitClaimedAssetAtomically(
        tmp,
        {
          kind: "2d",
          tempId: "t2",
          verifiedGameId: "102",
          displayName: "真图",
          family: "souls",
          sourcePackage: "ui.npk",
          sha256: pixelSha,
          extractedDate: "2026-12-27",
        },
        smallPng,
      );
      const docText = readFileSync(saved.provenanceDoc, "utf8");
      expect(docText).toContain(diskPngSha);
      expect(docText).not.toContain(pixelSha);

      const outside = join(tmp, "outside-escape");
      const rootInside = join(tmp, "controlled-root");
      mkdirSync(outside, { recursive: true });
      mkdirSync(rootInside, { recursive: true });
      symlinkSync(outside, join(rootInside, "escaped"), "junction");
      expect(() =>
        commitClaimedAssetAtomically(
          rootInside,
          {
            kind: "2d",
            tempId: "t3",
            verifiedGameId: "103",
            displayName: "逃逸测试",
            family: "escaped",
            sourcePackage: "ui.npk",
            sha256: diskPngSha,
            extractedDate: "2026-12-27",
          },
          smallPng,
        ),
      ).toThrow();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
