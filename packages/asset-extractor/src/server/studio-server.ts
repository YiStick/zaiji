/** @file 本地受控 BFF 归档服务：仅监听 127.0.0.1 并强制同源令牌、内容类型、哈希复核与互斥原子落盘。 */
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import {
  parseClaimCommitPayload,
  type Candidate2DSprite,
  type Candidate3DModel,
} from "../shared-schema/extractor-types.ts";
import {
  commitClaimedAssetAtomically,
  verifyClaimContentHash,
} from "./studio-claim-commit.ts";
import {
  PayloadTooLargeError,
  STUDIO_CSRF_HEADER,
  hasJsonContentType,
  hasValidStudioToken,
  isTrustedLoopbackRequest,
  readBoundedJsonBody,
  sendJson,
} from "./studio-http-guards.ts";

export { commitClaimedAssetAtomically } from "./studio-claim-commit.ts";
export {
  STUDIO_CSRF_HEADER,
  isTrustedLoopbackRequest,
  readBoundedJsonBody,
} from "./studio-http-guards.ts";

/** 严禁 Studio BFF 绑定的全网卡通配监听地址集合。 */
const UNSAFE_WILDCARD_BIND_ADDRS = new Set(["0.0.0.0", "::", "::0"]);

/** 绑定每个 Studio HTTP 服务实例的同源随机令牌，供同进程宿主与测试读取。 */
const SERVER_TOKENS = new WeakMap<Server, string>();

/**
 * 读取指定 Studio Server 实例绑定的 `X-Zaiji-Studio-Token` 鉴权令牌。
 * @param server `createStudioServer` 创建的 HTTP 服务实例。
 * @returns 服务端鉴权令牌字符串。
 */
export function getStudioServerToken(server: Server): string {
  const token = SERVER_TOKENS.get(server);
  if (!token) throw new Error("目标 Server 未绑定 Studio 鉴权令牌");
  return token;
}

/** Studio BFF 服务构造选项。 */
export interface CreateStudioServerOptions {
  readonly sprites2d: readonly Candidate2DSprite[];
  readonly models3d: readonly Candidate3DModel[];
  readonly outputRoot: string;
  readonly resolveTempBytes: (tempId: string) => Uint8Array | null;
  /** 可选预设同源鉴权令牌；缺省时每次自动生成 256-bit 随机令牌。 */
  readonly studioToken?: string;
}

/** 创建仅限本机回环访问的候选认领 HTTP 服务（含 Host/Origin/Token CSRF 防护、哈希复核与互斥落盘）。 */
export function createStudioServer(options: CreateStudioServerOptions): Server {
  const studioToken =
    options.studioToken !== undefined
      ? options.studioToken.trim()
      : randomBytes(32).toString("hex");
  if (!studioToken) {
    throw new Error("studioToken 不可为空字符串");
  }
  let commitQueue: Promise<void> = Promise.resolve();
  const runExclusiveCommit = <T>(fn: () => T): Promise<T> => {
    const task = commitQueue.then(fn, fn);
    commitQueue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };

  const server = createServer(async (req, res) => {
    if (!isTrustedLoopbackRequest(req)) {
      sendJson(res, 403, { ok: false, error: "拒绝非本机回环来源请求" });
      return;
    }
    if (req.method === "GET" && req.url === "/api/candidates") {
      sendJson(
        res,
        200,
        { sprites2d: options.sprites2d, models3d: options.models3d },
        { [STUDIO_CSRF_HEADER]: studioToken },
      );
      return;
    }
    if (req.method === "POST" && req.url === "/api/claim") {
      if (!hasValidStudioToken(req, studioToken)) {
        sendJson(res, 403, {
          ok: false,
          error: "缺少或无效的 X-Zaiji-Studio-Token 令牌",
        });
        return;
      }
      if (!hasJsonContentType(req)) {
        sendJson(res, 415, {
          ok: false,
          error: "仅接受 Content-Type: application/json 请求",
        });
        return;
      }
      let raw: unknown;
      try {
        raw = await readBoundedJsonBody(req);
      } catch (err) {
        if (res.writableEnded || res.destroyed) return;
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
      if (!(await verifyClaimContentHash(claim, bytes))) {
        sendJson(res, 400, {
          ok: false,
          error: "暂存候选内容哈希与认领声明不一致",
        });
        return;
      }
      try {
        const saved = await runExclusiveCommit(() =>
          commitClaimedAssetAtomically(options.outputRoot, claim, bytes),
        );
        sendJson(res, 200, { ok: true, ...saved });
      } catch {
        sendJson(res, 500, { ok: false, error: "认领资产归档落盘失败" });
      }
      return;
    }
    sendJson(res, 404, { ok: false, error: "未知接口" });
  });
  server.on("listening", () => {
    const addr = server.address();
    if (
      addr &&
      typeof addr === "object" &&
      UNSAFE_WILDCARD_BIND_ADDRS.has(addr.address)
    ) {
      server.close();
      const err = new Error(
        `拒绝在非回环通配地址监听 Studio 服务：${addr.address}`,
      );
      server.emit("error", err);
    }
  });
  SERVER_TOKENS.set(server, studioToken);
  return server;
}
