/** @file 本地受控 BFF HTTP 回环来源校验、同源令牌比对与有界 JSON 请求流读取。 */
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

/** 本地认领工作台防跨端口 CSRF 请求头名称。 */
export const STUDIO_CSRF_HEADER = "x-zaiji-studio-token" as const;

/** 认领 JSON 请求体最大允许字节数（64 KiB），防止内存耗尽。 */
const MAX_JSON_BODY_BYTES = 64 * 1024;
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const LOOPBACK_ORIGIN =
  /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const LOOPBACK_REMOTE_ADDRS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const JSON_CONTENT_TYPE = /^application\/json(?:\s*;|$)/i;

/** 请求体超出 64 KiB 上限时抛出的专用异常。 */
export class PayloadTooLargeError extends Error {}

/** 校验请求是否来自受信任的本机回环 Socket 地址及 Host / Origin / Fetch-Site（兼容 IPv4 与 IPv6 `[::1]`）。 */
export function isTrustedLoopbackRequest(req: IncomingMessage): boolean {
  const remoteAddr = req.socket?.remoteAddress;
  if (!remoteAddr || !LOOPBACK_REMOTE_ADDRS.has(remoteAddr)) return false;
  const host = req.headers.host;
  if (!host || !LOOPBACK_HOST.test(host)) return false;
  const origin = req.headers.origin;
  if (origin && !LOOPBACK_ORIGIN.test(origin)) return false;
  const fetchSite = req.headers["sec-fetch-site"];
  if (
    typeof fetchSite === "string" &&
    fetchSite !== "same-origin" &&
    fetchSite !== "none"
  ) {
    return false;
  }
  return true;
}

/** 恒定时间比对请求头中的 `X-Zaiji-Studio-Token` 是否与服务端实例令牌一致。 */
export function hasValidStudioToken(
  req: IncomingMessage,
  expected: string,
): boolean {
  const provided = req.headers[STUDIO_CSRF_HEADER];
  if (typeof provided !== "string" || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 校验请求是否显式声明 `Content-Type: application/json`。 */
export function hasJsonContentType(req: IncomingMessage): boolean {
  const raw = req.headers["content-type"];
  return typeof raw === "string" && JSON_CONTENT_TYPE.test(raw.trim());
}

/** 读取并解析有界 JSON 请求体；连接半途断开时立即释放分块缓冲。 */
export function readBoundedJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const abortWith = (err: unknown): void => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      rejectPromise(err);
    };
    req.on("data", (c: Buffer) => {
      if (settled) return;
      total += c.length;
      if (total > MAX_JSON_BODY_BYTES) {
        req.pause();
        abortWith(new PayloadTooLargeError("请求体超过 64 KiB 上限"));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      const rawText = Buffer.concat(chunks).toString("utf8");
      chunks.length = 0;
      try {
        resolvePromise(JSON.parse(rawText));
      } catch (err) {
        rejectPromise(err);
      }
    });
    req.on("error", abortWith);
    req.on("close", () => {
      if (!req.complete) abortWith(new Error("客户端请求流提前中断"));
    });
  });
}

/** 输出禁用缓存的 JSON HTTP 响应。 */
export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Readonly<Record<string, string>>,
): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}
