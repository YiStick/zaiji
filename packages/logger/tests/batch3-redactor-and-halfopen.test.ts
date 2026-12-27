/** @file 批次 3 @zaiji/logger 回归单测：非预置 Authorization、内联 sauth/私钥、UNC/WSL/编码路径、大文本预裁剪与半开探测防滞留。 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTauriBatchTransport,
  redactLogContext,
  redactMessageText,
  type LogRecord,
} from "../src/index.ts";

const BS = String.fromCharCode(92);

function makeRecord(level: LogRecord["level"], message: string): LogRecord {
  return { timestamp: "2026-01-01T00:00:00Z", level, category: "ui", message };
}

describe("@zaiji/logger 批次 3 全面脱敏加固与半开窗口刷盘闭环", () => {
  afterEach(() => vi.useRealTimers());

  it("完整掩码自定义/Digest Authorization 且二次调用严格幂等，绝不反漏真实密钥", () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ["Authorization: ApiKey sk-live-999888", "Authorization: [REDACTED]"],
      ["Authorization: Bot xoxb-secret-token", "Authorization: [REDACTED]"],
      [
        "Authorization: Negotiate YIIHcAYGKwYBBQUCoIIHZD",
        "Authorization: [REDACTED]",
      ],
      [
        'Authorization: Digest username="admin", realm="zaiji", response="94a08da1fecb"',
        "Authorization: [REDACTED]",
      ],
      [
        '{"Authorization": "ApiKey sk-live-999", "ok": true}',
        '{"Authorization": "[REDACTED]", "ok": true}',
      ],
      [
        '{"Authorization": "Digest username=\\"admin\\", response=\\"secret\\""}',
        '{"Authorization": "[REDACTED]"}',
      ],
      [
        "https://api.example.com/pull?Authorization=Custom_Secret_123&page=1",
        "https://api.example.com/pull?Authorization=[REDACTED]&page=1",
      ],
      [
        "失败 Authorization: Bearer eyJhbGciOi.sig 重试",
        "失败 Authorization: Bearer [REDACTED] 重试",
      ],
      [
        '{"Authorization": "Basic dXNlcjpwYXNz"}',
        '{"Authorization": "Basic [REDACTED]"}',
      ],
    ];

    for (const [raw, expected] of cases) {
      const once = redactMessageText(raw);
      expect(once).toBe(expected);
      expect(redactMessageText(once)).toBe(expected);
    }
  });

  it("脱敏私钥/JWT/sessionid/内联 sauth JSON、URL 实例、UNC/WSL/编码路径并保留括号标点", () => {
    const inlineSauth =
      '登录参数 sauth={"gameid":"g37","sessionid":"sid_99","nested":{"k":"v"}} sessionid=sid_99 private_key=MIIEvQIBADAN';
    const maskedInline = redactMessageText(inlineSauth);
    expect(maskedInline).toBe(
      "登录参数 sauth=[REDACTED] sessionid=[REDACTED] private_key=[REDACTED]",
    );
    expect(redactMessageText(maskedInline)).toBe(maskedInline);

    const uncAndPunct = [
      `[${BS}${BS}localhost${BS}c$${BS}Users${BS}stick${BS}AppData]`,
      `(${BS}${BS}fileserver${BS}Users${BS}stick),`,
      `${BS}${BS}wsl.localhost${BS}Ubuntu${BS}home${BS}stick${BS}work`,
      `${BS}${BS}wsl$${BS}Debian${BS}home${BS}stick`,
      `[C:${BS}Users${BS}stick]`,
      `(C:${BS}Users${BS}stick),`,
      "file:///C:/Users%5CJohn%20Doe%5CAppData/Local",
      "file:///Users%2Fstick/Library",
    ].join(" | ");
    expect(redactMessageText(uncAndPunct)).toBe(
      [
        `[${BS}${BS}localhost${BS}c$${BS}Users${BS}[USER]${BS}AppData]`,
        `(${BS}${BS}fileserver${BS}Users${BS}[USER]),`,
        `${BS}${BS}wsl.localhost${BS}Ubuntu${BS}home${BS}[USER]${BS}work`,
        `${BS}${BS}wsl$${BS}Debian${BS}home${BS}[USER]`,
        `[C:${BS}Users${BS}[USER]]`,
        `(C:${BS}Users${BS}[USER]),`,
        "file:///C:/Users%5C[USER]%5CAppData/Local",
        "file:///Users%2F[USER]/Library",
      ].join(" | "),
    );

    const ctx = redactLogContext({
      privateKeyPem: "-----BEGIN PRIVATE KEY-----...",
      signing_key: "sig-secret",
      accessKey: "ak-123",
      secret_key: "sk-123",
      clientSecret: "cs-123",
      jwt: "eyJhbG...",
      auth_token: "at-123",
      endpoint: new URL("https://admin:pwd@example.com/cb?sessionid=s123"),
    });
    expect(ctx).toEqual({
      privateKeyPem: "[REDACTED]",
      signing_key: "[REDACTED]",
      accessKey: "[REDACTED]",
      secret_key: "[REDACTED]",
      clientSecret: "[REDACTED]",
      jwt: "[REDACTED]",
      auth_token: "[REDACTED]",
      endpoint: "https://[REDACTED]@example.com/cb?sessionid=[REDACTED]",
    });
  });

  it("对 2MB 超大异常文本前置预裁剪，毫秒级完成且保留总长度标记", () => {
    const huge = `错误 C:${BS}Users${BS}stick token=secret999 ${"x".repeat(2_000_000)}`;
    const t0 = performance.now();
    const out = redactMessageText(huge);
    const costMs = performance.now() - t0;
    expect(costMs).toBeLessThan(250);
    expect(out).not.toContain("stick");
    expect(out).not.toContain("secret999");
    expect(out).toMatch(/\.\.\.\[truncated:\d+\]$/);
  });

  it("Half-Open 半开探测飞行窗口期内写入的 ERROR 立即续刷、常规 INFO 自动挂定时器不滞留", async () => {
    vi.useFakeTimers();
    let fail = true;
    let releaseProbe: (() => void) | null = null;
    const batches: string[][] = [];

    const transport = createTauriBatchTransport({
      batchSize: 3,
      flushIntervalMs: 100,
      maxConsecutiveFailures: 1,
      circuitCooldownMs: 500,
      sendBatch: async (entries) => {
        batches.push(entries.map((e) => e.message));
        if (fail) throw new Error("offline");
        if (releaseProbe) {
          const gate = new Promise<void>((resolve) => {
            releaseProbe = resolve;
          });
          await gate;
        }
      },
    });

    // 1. 首次失败直接触发熔断（maxConsecutiveFailures = 1）
    transport.write(makeRecord("ERROR", "trip-1"));
    await vi.advanceTimersByTimeAsync(0);
    expect(batches).toEqual([["trip-1"]]);

    // 2. 冷却期满后发起 Half-Open 探测（挂起在飞行中），期间写入普通 INFO（未满批）
    fail = false;
    releaseProbe = () => {};
    await vi.advanceTimersByTimeAsync(600);
    transport.write(makeRecord("INFO", "probe-1"));
    await Promise.resolve();
    transport.write(makeRecord("INFO", "during-probe-info"));

    // 放行探测成功：队列中的单条 INFO 应自动挂上 100ms 定时器并在到期后送达
    releaseProbe();
    releaseProbe = null;
    await vi.advanceTimersByTimeAsync(0);
    expect(batches).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(110);
    expect(batches[2]).toEqual(["during-probe-info"]);

    // 3. 再次触发熔断，验证半开飞行期内写入 ERROR 在探测恢复瞬间立即续刷
    fail = true;
    transport.write(makeRecord("ERROR", "trip-2"));
    await vi.advanceTimersByTimeAsync(0);

    fail = false;
    releaseProbe = () => {};
    await vi.advanceTimersByTimeAsync(600);
    transport.write(makeRecord("INFO", "probe-2"));
    await Promise.resolve();
    transport.write(makeRecord("ERROR", "during-probe-err"));

    const unlock = releaseProbe;
    releaseProbe = null;
    unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(batches.slice(-2)).toEqual([
      ["trip-2", "probe-2"],
      ["during-probe-err"],
    ]);
    transport.dispose?.();
  });
});
