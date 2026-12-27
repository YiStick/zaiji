/** @file PR-09A @zaiji/logger 深度脱敏、UTF-16 代理对安全截断、熔断冷却自动补刷与信封全字段守卫双极测试。 */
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

const BS = String.fromCharCode(92);

const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const hasNoLoneSurrogates = (input: string): boolean =>
  !LONE_SURROGATE_RE.test(input);

describe("@zaiji/logger PR-09A 正反双极回归", () => {
  afterEach(() => vi.useRealTimers());

  it("脱敏下划线前缀凭据、引号多段/转义凭据、单令牌 URL 与 \\\\?\\UNC\\，同时放行普通 query 邮箱与和风业务文案", () => {
    const secrets: ReadonlyArray<readonly [string, string]> = [
      [
        "access_token=ak_live_123 refresh_token=rk_456 app_secret=sec_789",
        "access_token=[REDACTED] refresh_token=[REDACTED] app_secret=[REDACTED]",
      ],
      [
        '{"access_token":"tok_1","cookie":"sid=1; uid=2; theme=ink"}',
        '{"access_token":"[REDACTED]","cookie":"[REDACTED]"}',
      ],
      [
        '{"sauth":"{\\"sessionid\\":\\"s99\\",\\"token\\":\\"t88\\"}"}',
        '{"sauth":"[REDACTED]"}',
      ],
      ['Cookie: _ga=1; session="xyz_quoted"; uid=7', "Cookie: [REDACTED]"],
      [
        "拉取仓库 https://ghp_SuperSecretPatToken@github.com/YiStick/zaiji.git",
        "拉取仓库 https://[REDACTED]@github.com/YiStick/zaiji.git",
      ],
      [
        "Proxy-Authorization: Basic dXNlcjpwYXNz",
        "Proxy-Authorization: Basic [REDACTED]",
      ],
      [
        `${BS}${BS}?${BS}UNC${BS}localhost${BS}c$${BS}Users${BS}stick${BS}AppData`,
        `${BS}${BS}?${BS}UNC${BS}localhost${BS}c$${BS}Users${BS}[USER]${BS}AppData`,
      ],
      [
        `${BS}${BS}?${BS}UNC${BS}wsl.localhost${BS}Ubuntu${BS}home${BS}stick`,
        `${BS}${BS}?${BS}UNC${BS}wsl.localhost${BS}Ubuntu${BS}home${BS}[USER]`,
      ],
      [
        `${BS}${BS}?${BS}C:${BS}Users${BS}stick${BS}Zaiji`,
        `${BS}${BS}?${BS}C:${BS}Users${BS}[USER]${BS}Zaiji`,
      ],
    ];
    for (const [raw, expected] of secrets) {
      const once = redactMessageText(raw);
      expect(once).toBe(expected);
      expect(redactMessageText(once)).toBe(expected);
    }

    // 反向放行：URL query/hash 中的 @ 邮箱或普通无敏感词文本不得被误判为 authority 凭据。
    const benign =
      "查询 https://api.example.com?contact=help@example.com#section@2 正常";
    expect(redactMessageText(benign)).toBe(benign);
  });

  it("跨 512 / 2048 边界截断 Emoji 代理对不产生孤立高代理项，且清洗既有孤立代理项防 serde_json 拒收", () => {
    // 构造第 511..513 跨 MAX_STRING_LENGTH(512) 边界的 Emoji '🌸' (\uD83C\uDF38)
    const boundary512 = `${"a".repeat(511)}🌸${"b".repeat(20)}`;
    const out512 = redactMessageText(boundary512);
    expect(hasNoLoneSurrogates(out512)).toBe(true);
    expect(out512).not.toContain("\uFFFD");
    expect(out512.startsWith(`${"a".repeat(511)}...[truncated:`)).toBe(true);

    // 构造第 2047..2049 跨 MAX_REGEX_SCAN_LENGTH(2048) 边界的生僻汉字 '𠮷' (\uD842\uDFB7)
    const boundary2048 = `${"x".repeat(2047)}𠮷tail`;
    const out2048 = redactMessageText(boundary2048);
    expect(hasNoLoneSurrogates(out2048)).toBe(true);

    // 原始输入自带孤立高低代理项时统一清洗为 U+FFFD，确保 JSON 序列化绝对安全。
    const malformed = `角色昵称\uD800异常\uDC00尾巴`;
    const healed = redactMessageText(malformed);
    expect(hasNoLoneSurrogates(healed)).toBe(true);
    expect(healed).toBe("角色昵称\uFFFD异常\uFFFD尾巴");

    const logger = createLogger({ now: () => "2026-01-01T00:00:00Z\uD800" });
    const rec = logger.log("ERROR", "reader", "错误\uD83D", {
      code: "E_BAD\uD800",
    })!;
    expect(hasNoLoneSurrogates(rec.timestamp)).toBe(true);
    expect(hasNoLoneSurrogates(rec.code!)).toBe(true);
    expect(hasNoLoneSurrogates(rec.message)).toBe(true);
  });

  it("redactLogContext 同步脱敏动态敏感键名并隔离抛异常 Getter，不崩溃主流程", () => {
    const hostObj: Record<string, unknown> = {
      [`C:${BS}Users${BS}stick${BS}profile.json`]: "io-error",
      ["https://ghp_pat@github.com/repo"]: 403,
      safeKey: "ok",
    };
    Object.defineProperty(hostObj, "explodingProp", {
      enumerable: true,
      get() {
        throw new Error("getter exploded");
      },
    });
    Object.defineProperty(hostObj, "secret_token_getter", {
      enumerable: true,
      get() {
        throw new Error("should not even invoke sensitive getter");
      },
    });

    const sanitized = redactLogContext(hostObj)!;
    expect(sanitized[`C:${BS}Users${BS}[USER]${BS}profile.json`]).toBe(
      "io-error",
    );
    expect(sanitized["https://[REDACTED]@github.com/repo"]).toBe(403);
    expect(sanitized.explodingProp).toBe("[ThrownOnAccess]");
    expect(sanitized.secret_token_getter).toBe("[REDACTED]");
    expect(sanitized.safeKey).toBe("ok");
  });

  it("熔断冷却到期后即使无任何新日志写入，仍自动单次补刷积压的 ERROR 队列", async () => {
    vi.useFakeTimers();
    let fail = true;
    const flushed: string[][] = [];
    const transport = createTauriBatchTransport({
      batchSize: 5,
      flushIntervalMs: 100,
      maxConsecutiveFailures: 1,
      circuitCooldownMs: 400,
      sendBatch: async (entries) => {
        if (fail) throw new Error("transient lock");
        flushed.push(entries.map((e) => e.message));
      },
    });

    const err: LogRecord = {
      timestamp: "2026-01-01T00:00:00Z",
      level: "ERROR",
      category: "storage",
      message: "critical-save-error",
    };
    transport.write(err);
    await vi.advanceTimersByTimeAsync(0);
    expect(flushed).toHaveLength(0);

    // 后端在冷却期内恢复，后续零新日志写入，到期后自动补刷积压 ERROR。
    fail = false;
    await vi.advanceTimersByTimeAsync(410);
    expect(flushed).toEqual([["critical-save-error"]]);
    transport.dispose?.();
  });

  it("isWorkerLogEnvelope 严格校验 code / retryable / context / breadcrumbs 运行时类型", () => {
    const validBase = {
      timestamp: "2026-01-01T00:00:00Z",
      level: "ERROR",
      category: "calc",
      message: "worker failed",
    };
    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: {
          ...validBase,
          code: "E_CALC",
          retryable: true,
          context: { step: 2 },
          breadcrumbs: [{ ...validBase, level: "INFO", code: "C_START" }],
        },
      }),
    ).toBe(true);

    const badCrumb1 = { ...validBase, timestamp: "" };
    const badCrumb2 = { ...validBase, code: 99 };
    const invalidExtras = [
      { code: 123 },
      { retryable: "yes" },
      { context: null },
      { context: ["not-record"] },
      { breadcrumbs: "not-array" },
      { breadcrumbs: [null] },
      { breadcrumbs: [badCrumb1] },
      { breadcrumbs: [badCrumb2] },
    ];
    for (const extra of invalidExtras) {
      expect(
        isWorkerLogEnvelope({
          type: WORKER_LOG_MESSAGE_TYPE,
          record: { ...validBase, ...extra },
        }),
      ).toBe(false);
    }
  });
});
