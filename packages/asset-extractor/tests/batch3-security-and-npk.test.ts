/** @file 批次 3 回归单测：零信任路径穿越拦截、并发认领互斥与断流释放。 */
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractAtlasFrameRgba } from "../src/pipeline-2d/atlas-slicer.ts";
import { packGlbBinary } from "../src/pipeline-3d/glb-exporter.ts";
import {
  STUDIO_CSRF_HEADER,
  commitClaimedAssetAtomically,
  createStudioServer,
  getStudioServerToken,
  readBoundedJsonBody,
} from "../src/server/studio-server.ts";
import type { ClaimCommitPayload } from "../src/shared-schema/extractor-types.ts";

describe("批次 3 离线提取器路径安全、并发落盘与断流保护回归", () => {
  it("直接调用 commitClaimedAssetAtomically 强制拦截伪造路径段并拦截越界图集框", () => {
    expect(() =>
      extractAtlasFrameRgba(Buffer.alloc(16), 2, 2, {
        name: "bad",
        x: -1,
        y: 0,
        width: 1,
        height: 1,
      }),
    ).toThrow(RangeError);
    expect(() =>
      extractAtlasFrameRgba(Buffer.alloc(16), 2, 2, {
        name: "oob",
        x: 1,
        y: 1,
        width: 2,
        height: 1,
      }),
    ).toThrow(RangeError);

    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-claim-"));
    try {
      const forged: ClaimCommitPayload = {
        kind: "3d",
        tempId: "../escape",
        verifiedGameId: "1001",
        displayName: "伪造调用",
        family: "shikigami",
        sourcePackage: "a.npk",
        sha256: "a".repeat(64),
        extractedDate: "2026-12-26",
      };
      expect(() =>
        commitClaimedAssetAtomically(tmp, forged, new Uint8Array([1])),
      ).toThrow("认领归档参数未通过安全边界校验");

      const valid: ClaimCommitPayload = { ...forged, tempId: "cand_ok" };
      mkdirSync(join(tmp, "shikigami", "1001.glb"), { recursive: true });
      expect(() =>
        commitClaimedAssetAtomically(tmp, valid, new Uint8Array([1])),
      ).toThrow("拒绝覆盖符号链接或目录节点");
      expect(
        readdirSync(join(tmp, "shikigami")).filter((n) => n.includes(".tmp-")),
      ).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("支持并发认领互斥追加来源表、拦截空令牌与提前断流释放", async () => {
    expect(() =>
      createStudioServer({
        sprites2d: [],
        models3d: [],
        outputRoot: ".",
        studioToken: "   ",
        resolveTempBytes: () => null,
      }),
    ).toThrow("studioToken 不可为空字符串");
    expect(() => getStudioServerToken({} as Server)).toThrow(
      "目标 Server 未绑定 Studio 鉴权令牌",
    );

    const fakeStream = Object.assign(new EventEmitter(), {
      complete: false,
      pause: () => undefined,
    }) as unknown as IncomingMessage;
    const pendingRead = readBoundedJsonBody(fakeStream);
    fakeStream.emit("data", Buffer.from('{"half":'));
    fakeStream.emit("close");
    await expect(pendingRead).rejects.toThrow("客户端请求流提前中断");

    const tmp = mkdtempSync(join(tmpdir(), "zaiji-b3-mutex-"));
    const payloadBytes = new Uint8Array(
      packGlbBinary({ asset: { version: "2.0" } }, Buffer.from([9, 8, 7, 6])),
    );
    const sha = createHash("sha256").update(payloadBytes).digest("hex");
    const server = createStudioServer({
      sprites2d: [],
      models3d: [],
      outputRoot: tmp,
      resolveTempBytes: () => payloadBytes,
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
      const ids = ["201", "202", "203", "204"];
      const responses = await Promise.all(
        ids.map((id) =>
          fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              kind: "3d",
              tempId: `cand_${id}`,
              verifiedGameId: id,
              displayName: `并发角色${id}`,
              family: "shikigami",
              sourcePackage: "model.npk",
              sha256: sha,
              extractedDate: "2026-12-26",
            }),
          }),
        ),
      );
      expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
      const doc = readFileSync(
        join(tmp, "shikigami", "资产来源说明.md"),
        "utf8",
      );
      for (const id of ids) expect(doc).toContain(`shikigami/${id}`);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
