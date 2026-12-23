/** @file 补齐 @zaiji/logger 错误归一化与深度脱敏全分支回归测试。 */
import { describe, expect, it } from "vitest";
import {
  ZaijiError,
  normalizeUnknownError,
  redactLogContext,
  redactMessageText,
} from "../src/index.ts";

describe("@zaiji/logger 错误归一化与脱敏全分支", () => {
  it("覆盖 ZaijiError、原生 Error、字符串、普通字典与空值归一化分支", () => {
    const zErr = new ZaijiError({
      category: "reader",
      code: "READ_FAIL",
      message: "读取超时",
      retryable: true,
      context: { pid: 12 },
      cause: new Error("pipe closed"),
    });
    expect(normalizeUnknownError(zErr).retryable).toBe(true);

    const noStackZErr = new ZaijiError({
      category: "storage",
      code: "DISK_FULL",
      message: "磁盘满",
    });
    noStackZErr.stack = undefined;
    expect(normalizeUnknownError(noStackZErr).stackSummary).toBeUndefined();

    const namedEmptyErr = new RangeError("");
    const normRange = normalizeUnknownError(namedEmptyErr, "calc", "FALLBACK");
    expect(normRange.code).toBe("RangeError");
    expect(normRange.message).toBe("发生未命名异常");

    const plainErr = new Error("普通错误");
    expect(normalizeUnknownError(plainErr, "ui", "E_UI").code).toBe("E_UI");

    expect(normalizeUnknownError("明文错误").message).toBe("明文错误");
    expect(normalizeUnknownError("").message).toBe("发生空字符串错误");

    expect(
      normalizeUnknownError({
        code: "IPC_ERR",
        message: "桥接断开",
        retryable: true,
      }),
    ).toEqual({
      category: "ui",
      code: "IPC_ERR",
      message: "桥接断开",
      retryable: true,
    });
    expect(normalizeUnknownError({})).toEqual({
      category: "ui",
      code: "UNEXPECTED_ERROR",
      message: "外部返回未说明的结构化错误",
      retryable: false,
    });
    expect(normalizeUnknownError(null).message).toBe("未知异常");
    expect(normalizeUnknownError(404).message).toBe("404");
  });

  it("覆盖超长文本截断、BigInt/Symbol、深层嵌套、大数组与大字典脱敏分支", () => {
    const longMsg = `/home/alice/secret token=xyz123 ${"a".repeat(530)}`;
    const masked = redactMessageText(longMsg);
    expect(masked).toContain("/home/[USER]/secret");
    expect(masked).toContain("token=[REDACTED]");
    expect(masked).toContain("...[truncated:");

    expect(redactLogContext(undefined)).toBeUndefined();

    const circular: Record<string, unknown> = { ok: true };
    circular.self = circular;

    const bigSoulMap: Record<string, number> = {};
    for (let i = 0; i < 25; i += 1) bigSoulMap[`s${i}`] = i;

    const sanitized = redactLogContext(
      {
        nil: null,
        undef: undefined,
        flag: false,
        count: 7,
        big: 9007199254740993n,
        sym: Symbol("tag"),
        apiKey: "top-secret",
        circular,
        souls: [1, 2, 3],
        hero_equips: bigSoulMap,
        longList: Array.from({ length: 24 }, (_, idx) => idx),
        smallList: ["ok", 2],
        deep: { l1: { l2: { l3: { l4: "too-deep" } } } },
      },
      3,
    )!;

    expect(sanitized.big).toBe("9007199254740993");
    expect(sanitized.sym).toBe("Symbol(tag)");
    expect(sanitized.apiKey).toBe("[REDACTED]");
    expect((sanitized.circular as Record<string, unknown>).self).toBe(
      "[Circular]",
    );
    expect(sanitized.souls).toBe("[SnapshotCollection(count=3) redacted]");
    expect(sanitized.hero_equips).toBe("[SnapshotMap(keys=25) redacted]");
    expect((sanitized.longList as Record<string, unknown>).summary).toContain(
      "Array(length=24)",
    );
    expect(
      (
        (sanitized.deep as Record<string, unknown>).l1 as Record<
          string,
          unknown
        >
      ).l2,
    ).toBe("[MaxDepthExceeded]");
  });
});
