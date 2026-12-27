/** @file 验证 @zaiji/asset-extractor 认领契约校验、GLB 无二进制块与 BFF 鉴权/异常分支。 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deduplicateSpritesByPixelHash } from "../src/pipeline-2d/atlas-slicer.ts";
import { packGlbBinary } from "../src/pipeline-3d/glb-exporter.ts";
import {
  STUDIO_CSRF_HEADER,
  commitClaimedAssetAtomically,
  createStudioServer,
  getStudioServerToken,
} from "../src/server/studio-server.ts";
import { parseClaimCommitPayload } from "../src/shared-schema/extractor-types.ts";

describe("@zaiji/asset-extractor 认领契约、GLB 与 BFF 异常分支", () => {
  it("覆盖 tempId 路径段校验、无二进制 GLB、3D 归档追加登记与 BFF 400/403/404/413/415 分支", async () => {
    expect(parseClaimCommitPayload(null)).toBeNull();
    expect(parseClaimCommitPayload([])).toBeNull();
    expect(parseClaimCommitPayload({ kind: "bad" })).toBeNull();
    const glbBytes = new Uint8Array(
      packGlbBinary({ asset: { version: "2.0" } }, Buffer.from([1, 2, 3, 4])),
    );
    const glbSha = createHash("sha256").update(glbBytes).digest("hex");
    const baseReq = {
      kind: "3d",
      tempId: "t3d",
      verifiedGameId: "seimei-child",
      displayName: "少时之约",
      family: "seimei",
      sourcePackage: "model.npk",
      sha256: glbSha.toUpperCase(),
      extractedDate: "2026-12-05",
    };
    expect(parseClaimCommitPayload({ ...baseReq, tempId: " " })).toBeNull();
    expect(
      parseClaimCommitPayload({ ...baseReq, tempId: "../escape" }),
    ).toBeNull();
    expect(parseClaimCommitPayload({ ...baseReq, tempId: " t3d " })).toBeNull();
    expect(parseClaimCommitPayload({ ...baseReq, sha256: "short" })).toBeNull();
    expect(
      parseClaimCommitPayload({
        ...baseReq,
        family: `bad${String.fromCharCode(92)}dir`,
      }),
    ).toBeNull();
    expect(
      parseClaimCommitPayload({ ...baseReq, verifiedGameId: "CON" }),
    ).toBeNull();
    expect(parseClaimCommitPayload({ ...baseReq, family: "a:b" })).toBeNull();

    const valid3d = parseClaimCommitPayload(baseReq)!;
    expect(valid3d.kind).toBe("3d");

    const knownFiltered = deduplicateSpritesByPixelHash(
      [
        {
          name: "k.png",
          pngBuffer: Buffer.alloc(1),
          width: 4,
          height: 4,
          pixelSha256: "known",
        },
      ],
      new Set(["known"]),
    );
    expect(knownFiltered).toEqual([]);

    const jsonOnlyGlb = packGlbBinary({ ab: "cd" }, Buffer.alloc(0));
    expect(jsonOnlyGlb.toString("ascii", 0, 4)).toBe("glTF");
    expect(jsonOnlyGlb.length % 4).toBe(0);

    const tmp = mkdtempSync(join(tmpdir(), "zaiji-bff-"));
    const firstSave = commitClaimedAssetAtomically(tmp, valid3d, glbBytes);
    expect(firstSave.targetFile.endsWith(".glb")).toBe(true);
    const trimmedDoc = readFileSync(firstSave.provenanceDoc, "utf8").trimEnd();
    writeFileSync(firstSave.provenanceDoc, trimmedDoc, "utf8");
    commitClaimedAssetAtomically(
      tmp,
      { ...valid3d, verifiedGameId: "seimei-adult" },
      new Uint8Array(
        packGlbBinary({ asset: { version: "2.0" } }, Buffer.from([5, 6])),
      ),
    );
    commitClaimedAssetAtomically(
      tmp,
      { ...valid3d, verifiedGameId: "seimei-black" },
      new Uint8Array(
        packGlbBinary({ asset: { version: "2.0" } }, Buffer.from([7, 8])),
      ),
    );
    expect(readFileSync(firstSave.provenanceDoc, "utf8")).toContain(
      "seimei-black",
    );

    const server = createStudioServer({
      sprites2d: [],
      models3d: [],
      outputRoot: tmp,
      resolveTempBytes: () => null,
    });
    const token = getStudioServerToken(server);
    const authJsonHeaders = {
      "content-type": "application/json",
      [STUDIO_CSRF_HEADER]: token,
    };
    await new Promise<void>((res) =>
      server.listen(0, "127.0.0.1", () => res()),
    );
    try {
      const { port } = server.address() as AddressInfo;
      expect((await fetch(`http://127.0.0.1:${port}/api/unknown`)).status).toBe(
        404,
      );
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: {
              "content-type": "text/plain",
              [STUDIO_CSRF_HEADER]: token,
            },
            body: "{}",
          })
        ).status,
      ).toBe(415);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: authJsonHeaders,
            body: "{bad",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: authJsonHeaders,
            body: "{}",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: authJsonHeaders,
            body: JSON.stringify(valid3d),
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: { ...authJsonHeaders, origin: "https://evil.example" },
            body: "{}",
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await fetch(`http://127.0.0.1:${port}/api/claim`, {
            method: "POST",
            headers: authJsonHeaders,
            body: "x".repeat(70 * 1024),
          })
        ).status,
      ).toBe(413);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
