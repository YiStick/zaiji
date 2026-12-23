/** @file 本地受控 BFF 归档服务：仅监听 127.0.0.1 并执行候选队列读取与原子归档落盘。 */
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { join } from "node:path";
import {
  formatProvenanceMarkdownRow,
  parseClaimCommitPayload,
  type Candidate2DSprite,
  type Candidate3DModel,
  type ClaimCommitPayload,
} from "../shared-schema/extractor-types.ts";

/** 原子写入目标文件并追加中文来源登记文档。 */
export function commitClaimedAssetAtomically(
  outputRoot: string,
  claim: ClaimCommitPayload,
  contentBytes: Uint8Array,
): { readonly targetFile: string; readonly provenanceDoc: string } {
  const familyDir = join(outputRoot, claim.family);
  mkdirSync(familyDir, { recursive: true });

  const ext = claim.kind === "3d" ? ".glb" : ".png";
  const targetFile = join(familyDir, `${claim.verifiedGameId}${ext}`);
  const tempFile = `${targetFile}.tmp-${process.pid}-${randomUUID()}`;
  writeFileSync(tempFile, contentBytes);
  renameSync(tempFile, targetFile);

  const LF = String.fromCharCode(10);
  const provenanceDoc = join(familyDir, "资产来源说明.md");
  const row = formatProvenanceMarkdownRow(claim);
  if (!existsSync(provenanceDoc)) {
    const header = [
      `# ${claim.family} 资产来源与核验登记`,
      "",
      "| 编号路径 | 名称 | 来源包 | 状态 | 提取日期 | SHA-256 |",
      "| :--- | :--- | :--- | :--- | :--- | :--- |",
      row,
      "",
    ].join(LF);
    writeFileSync(provenanceDoc, header, "utf8");
  } else {
    const prev = readFileSync(provenanceDoc, "utf8");
    const sep = prev.endsWith(LF) ? "" : LF;
    writeFileSync(provenanceDoc, `${prev}${sep}${row}${LF}`, "utf8");
  }
  return { targetFile, provenanceDoc };
}

/** 认领 JSON 请求体最大允许字节数（64 KiB），防止内存耗尽。 */
const MAX_JSON_BODY_BYTES = 64 * 1024;
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i;
const LOOPBACK_ORIGIN = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i;

function isTrustedLoopbackRequest(req: IncomingMessage): boolean {
  const host = req.headers.host;
  if (!host || !LOOPBACK_HOST.test(host)) return false;
  const origin = req.headers.origin;
  if (origin && !LOOPBACK_ORIGIN.test(origin)) return false;
  return true;
}

class PayloadTooLargeError extends Error {}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on("data", (c: Buffer) => {
      if (settled) return;
      total += c.length;
      if (total > MAX_JSON_BODY_BYTES) {
        settled = true;
        req.pause();
        rejectPromise(new PayloadTooLargeError("请求体超过 64 KiB 上限"));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        resolvePromise(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (e) {
        rejectPromise(e);
      }
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      rejectPromise(err);
    });
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

/** 创建仅限本机回环访问的候选认领 HTTP 服务（含 Host/Origin CSRF 防护与请求体上限）。 */
export function createStudioServer(options: {
  readonly sprites2d: readonly Candidate2DSprite[];
  readonly models3d: readonly Candidate3DModel[];
  readonly outputRoot: string;
  readonly resolveTempBytes: (tempId: string) => Uint8Array | null;
}): Server {
  return createServer(async (req, res) => {
    if (!isTrustedLoopbackRequest(req)) {
      sendJson(res, 403, { ok: false, error: "拒绝非本机回环来源请求" });
      return;
    }
    if (req.method === "GET" && req.url === "/api/candidates") {
      sendJson(res, 200, {
        sprites2d: options.sprites2d,
        models3d: options.models3d,
      });
      return;
    }
    if (req.method === "POST" && req.url === "/api/claim") {
      let raw: unknown;
      try {
        raw = await readJsonBody(req);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          res.setHeader("connection", "close");
          sendJson(res, 413, { ok: false, error: err.message });
          res.once("finish", () => req.destroy());
        } else {
          sendJson(res, 400, { ok: false, error: "请求体不是有效 JSON" });
        }
        return;
      }
      const claim = parseClaimCommitPayload(raw);
      if (!claim) {
        sendJson(res, 400, { ok: false, error: "认领请求参数校验未通过" });
        return;
      }
      let bytes: Uint8Array | null;
      try {
        bytes = options.resolveTempBytes(claim.tempId);
      } catch {
        sendJson(res, 500, { ok: false, error: "读取暂存候选文件失败" });
        return;
      }
      if (!bytes) {
        sendJson(res, 404, { ok: false, error: "未找到对应暂存候选文件" });
        return;
      }
      try {
        const saved = commitClaimedAssetAtomically(
          options.outputRoot,
          claim,
          bytes,
        );
        sendJson(res, 200, { ok: true, ...saved });
      } catch {
        sendJson(res, 500, { ok: false, error: "认领资产归档落盘失败" });
      }
      return;
    }
    sendJson(res, 404, { ok: false, error: "未知接口" });
  });
}
