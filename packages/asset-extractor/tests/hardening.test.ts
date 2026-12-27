/** @file 核验本地 BFF 服务异常处理、哈希失配拦截、超限请求与 Markdown 表格转义加固。 */
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { packGlbBinary } from "../src/pipeline-3d/glb-exporter.ts";
import {
  STUDIO_CSRF_HEADER,
  createStudioServer,
  getStudioServerToken,
} from "../src/server/studio-server.ts";
import {
  formatProvenanceMarkdownRow,
  parseClaimCommitPayload,
} from "../src/shared-schema/extractor-types.ts";

const VALID_SHA = "a".repeat(64);

describe("@zaiji/asset-extractor 加固分支核验", () => {
  it("拒绝含换行控制符的认领字段并转义 Markdown 竖线与反引号", () => {
    expect(
      parseClaimCommitPayload({
        kind: "2d",
        tempId: "t1",
        verifiedGameId: "hero_1",
        displayName: "bad\n|injected|",
        family: "shikigami",
        sourcePackage: "res.npk",
        sha256: VALID_SHA,
        extractedDate: "2026-12-23",
      }),
    ).toBeNull();

    const row = formatProvenanceMarkdownRow({
      kind: "2d",
      tempId: "t1",
      verifiedGameId: "hero_1",
      displayName: "A|B`C",
      family: "shikigami",
      sourcePackage: "pkg|1",
      sha256: VALID_SHA,
      extractedDate: "2026-12-23",
    });
    expect(row).toContain("A\\|B\\`C");
    expect(row).toContain("pkg\\|1");
  });

  it("resolveTempBytes 抛错返回 500、跨站 Fetch-Site 返回 403、超限体返回 413", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-ext-hardening-"));
    const server = createStudioServer({
      sprites2d: [],
      models3d: [],
      outputRoot: tmp,
      studioToken: "fixed-studio-token-for-test",
      resolveTempBytes: () => {
        throw new Error("boom");
      },
    });
    const token = getStudioServerToken(server);
    const headers = {
      "content-type": "application/json",
      [STUDIO_CSRF_HEADER]: token,
    };
    await new Promise<void>((res) =>
      server.listen(0, "127.0.0.1", () => res()),
    );
    try {
      const { port } = server.address() as AddressInfo;
      const errRes = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: "2d",
          tempId: "t1",
          verifiedGameId: "hero_1",
          displayName: "测试",
          family: "shikigami",
          sourcePackage: "res.npk",
          sha256: VALID_SHA,
          extractedDate: "2026-12-23",
        }),
      });
      expect(errRes.status).toBe(500);

      const crossSiteRes = await fetch(
        `http://127.0.0.1:${port}/api/candidates`,
        {
          headers: { "sec-fetch-site": "cross-site" },
        },
      );
      expect(crossSiteRes.status).toBe(403);

      const badHostStatus = await new Promise<number>((resolve, reject) => {
        const req = httpRequest(
          {
            host: "127.0.0.1",
            port,
            path: "/api/candidates",
            headers: { host: "evil.example" },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        );
        req.on("error", reject);
        req.end();
      });
      expect(badHostStatus).toBe(403);

      const bigRes = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers,
        body: "x".repeat(70 * 1024),
      });
      expect(bigRes.status).toBe(413);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("候选内容哈希失配返回 400，归档写盘失败返回 500 而不崩溃", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "zaiji-ext-fail-"));
    const blockingFile = join(tmp, "not-a-dir");
    writeFileSync(blockingFile, "x");
    const realBytes = new Uint8Array(
      packGlbBinary({ asset: { version: "2.0" } }, Buffer.from([1, 2, 3])),
    );
    const realSha = createHash("sha256").update(realBytes).digest("hex");
    const server = createStudioServer({
      sprites2d: [],
      models3d: [],
      outputRoot: blockingFile,
      resolveTempBytes: () => realBytes,
    });
    const headers = {
      "content-type": "application/json",
      [STUDIO_CSRF_HEADER]: getStudioServerToken(server),
    };
    await new Promise<void>((res) =>
      server.listen(0, "127.0.0.1", () => res()),
    );
    try {
      const { port } = server.address() as AddressInfo;
      const mismatchRes = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: "2d",
          tempId: "t1",
          verifiedGameId: "hero_1",
          displayName: "哈希失配",
          family: "shikigami",
          sourcePackage: "res.npk",
          sha256: VALID_SHA,
          extractedDate: "2026-12-23",
        }),
      });
      expect(mismatchRes.status).toBe(400);

      const res = await fetch(`http://127.0.0.1:${port}/api/claim`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          kind: "3d",
          tempId: "t1",
          verifiedGameId: "hero_1",
          displayName: "测试",
          family: "shikigami",
          sourcePackage: "res.npk",
          sha256: realSha,
          extractedDate: "2026-12-23",
        }),
      });
      expect(res.status).toBe(500);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
