/** @file PR-09A 二轮盲审回归单测：防 ReDoS、URL 跨字段零误伤、引号包裹 Cookie、非字符串对象孤立代理项、飞行刷盘防击穿与超长截断二次幂等。 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WORKER_LOG_MESSAGE_TYPE,
  createLogger,
  createTauriBatchTransport,
  isWorkerLogEnvelope,
  redactLogContext,
  redactMessageText,
  type LogRecord,
} from "../src/index.ts";

const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const JSON_LONE_ESCAPE_RE =
  /\\ud[89ab][0-9a-f]{2}(?!\\ud[c-f][0-9a-f]{2})|(?<!\\ud[89ab][0-9a-f]{2})\\ud[c-f][0-9a-f]{2}/i;

describe("@zaiji/logger PR-09A 二轮盲审专项回归", () => {
  afterEach(() => vi.useRealTimers());

  it("连字符重复词根零灾难性回溯（2KB < 25ms），且单令牌 URL 绝不跨引号/中文标点吞噬无尾斜杠域名", () => {
    const adversarial = "jwt-".repeat(512);
    const t0 = performance.now();
    const res = redactMessageText(adversarial);
    expect(performance.now() - t0).toBeLessThan(25);
    expect(res.startsWith("jwt-jwt-")).toBe(true);

    const jsonOrigin =
      '{"origin":"https://tauri.localhost","contact":"help@example.com"}';
    expect(redactMessageText(jsonOrigin)).toBe(jsonOrigin);
    const cnPunct =
      "镜像源https://mirror.example.com，反馈邮箱support@example.com";
    expect(redactMessageText(cnPunct)).toBe(cnPunct);
  });

  it("完整脱敏外层引号包裹的多段 Cookie / Set-Cookie 协议头且二次调用严格幂等，不吞闭合引号", () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      [
        'curl -H "Cookie: _ga=1; uid=778899" https://example.com',
        'curl -H "Cookie: [REDACTED]" https://example.com',
      ],
      [
        '{"rawHeader": "Cookie: _ga=1; uid=778899"}',
        '{"rawHeader": "Cookie: [REDACTED]"}',
      ],
      [
        "curl -H 'Cookie: a=1; session=\"xyz\"; b=2' https://example.com",
        "curl -H 'Cookie: [REDACTED]' https://example.com",
      ],
      [
        'curl -H "Set-Cookie: a=1; HttpOnly" https://example.com',
        'curl -H "Set-Cookie: [REDACTED]" https://example.com',
      ],
      ["Cookie: ", "Cookie: "],
      ["Set-Cookie:   ", "Set-Cookie:   "],
      ['curl -H "Cookie: "', 'curl -H "Cookie: "'],
    ];
    for (const [raw, expected] of cases) {
      const once = redactMessageText(raw);
      expect(once).toBe(expected);
      expect(redactMessageText(once)).toBe(expected);
    }
  });

  it("清洗 Error.name / RegExp / Symbol / captureError 兜底中的孤立代理项与凭据，且安全隔离 __proto__ 自有键与超长二次幂等", () => {
    const err = new Error("msg");
    err.name = "CustomErr\uD800 token=sec_123";
    const parsedProto = JSON.parse(
      '{"__proto__":{"polluted":"token=bad_123"},"ok":1}',
    ) as Record<string, unknown>;
    const ctx = redactLogContext({
      err,
      re: new RegExp("foo\uD800|token=sec_456"),
      sym: Symbol("sym\uD800 token=sec_789"),
      protoBox: parsedProto,
    })!;

    const json = JSON.stringify(ctx);
    expect(JSON_LONE_ESCAPE_RE.test(json)).toBe(false);
    expect(LONE_SURROGATE_RE.test((ctx.err as { name: string }).name)).toBe(
      false,
    );
    expect(LONE_SURROGATE_RE.test(ctx.re as string)).toBe(false);
    expect(LONE_SURROGATE_RE.test(ctx.sym as string)).toBe(false);
    expect((ctx.err as { name: string }).name).toContain("\uFFFD");
    expect(json).not.toContain("sec_123");
    expect(json).not.toContain("sec_456");
    expect(json).not.toContain("sec_789");
    expect(json).not.toContain("bad_123");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // 验证 captureError 产出的 ERROR 记录在 timestamp 与 code 含孤立代理项时均完成清洗。
    const badClockLogger = createLogger({
      minLevel: "ERROR",
      now: () => "2026-01-01T00:00:00Z\uD800",
    });
    const fallbackErr = new Error("x");
    fallbackErr.name = "E\uD800";
    const captured = badClockLogger.category("ui").captureError(fallbackErr);
    expect(LONE_SURROGATE_RE.test(captured.timestamp)).toBe(false);
    expect(LONE_SURROGATE_RE.test(captured.code!)).toBe(false);
    expect(JSON_LONE_ESCAPE_RE.test(JSON.stringify(captured))).toBe(false);

    // 超长文本（含切在 [REDACTED] / Bearer 方案名 / Cookie 冒号空格边界）二次脱敏必须 100% 恒等。
    for (const longRaw of [
      "a".repeat(600),
      `${"a".repeat(505)}token=secret_${"b".repeat(80)}`,
      `${"a".repeat(491)} Authorization: Bearer eyJhbGci.sig${"z".repeat(80)}`,
      `${"a".repeat(503)} Cookie: _ga=1; uid=778899\n${"z".repeat(80)}`,
    ]) {
      const once = redactMessageText(longRaw);
      expect(redactMessageText(once)).toBe(once);
    }
  });

  it("飞行刷盘期写入普通 INFO 不抢占失败后的熔断冷却定时器，且 isWorkerLogEnvelope 拒绝 Date/Map 等非纯字典 context", async () => {
    vi.useFakeTimers();
    let releaseInFlight!: () => void;
    const sentAt: number[] = [];
    const transport = createTauriBatchTransport({
      batchSize: 5,
      flushIntervalMs: 100,
      maxConsecutiveFailures: 1,
      circuitCooldownMs: 10_000,
      sendBatch: async () => {
        sentAt.push(Date.now());
        await new Promise<void>((resolve) => {
          releaseInFlight = resolve;
        });
        throw new Error("backend down");
      },
    });
    const mk = (level: LogRecord["level"], message: string): LogRecord => ({
      timestamp: "2026-01-01T00:00:00Z",
      level,
      category: "ui",
      message,
    });

    transport.write(mk("ERROR", "e1"));
    await vi.advanceTimersByTimeAsync(5);
    // 飞行等待期写入未满批普通 INFO，不得挂 100ms 常规 timer 覆盖后续 10s 熔断冷却。
    transport.write(mk("INFO", "i1"));
    await vi.advanceTimersByTimeAsync(15);
    releaseInFlight();
    await vi.advanceTimersByTimeAsync(0);
    expect(sentAt).toHaveLength(1);

    // 推进 500ms（远小于 10_000ms 冷却期），绝不可提前击穿熔断发起第 2 次请求！
    await vi.advanceTimersByTimeAsync(500);
    expect(sentAt).toHaveLength(1);
    transport.dispose?.();

    const base = {
      timestamp: "2026-01-01T00:00:00Z",
      level: "INFO",
      category: "calc",
      message: "ok",
    };
    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: {
          ...base,
          context: Object.create(null) as Record<string, unknown>,
        },
      }),
    ).toBe(true);
    for (const nonPlain of [
      new Date(),
      new Map(),
      new Set(),
      /re/,
      new Uint8Array(4),
    ]) {
      expect(
        isWorkerLogEnvelope({
          type: WORKER_LOG_MESSAGE_TYPE,
          record: { ...base, context: nonPlain },
        }),
      ).toBe(false);
    }
  });
});
