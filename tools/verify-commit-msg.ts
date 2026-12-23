/** @file 校验 Conventional Commits 提交信息格式：<type>(<scope>): <中文祈使句 ≤ 50 字，无尾句号>。 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** 允许的提交类型白名单。 */
export const ALLOWED_COMMIT_TYPES = new Set([
  "feat",
  "fix",
  "refactor",
  "style",
  "docs",
  "test",
  "chore",
  "perf",
  "build",
  "ci",
]);

/** 允许的提交范围白名单（覆盖全仓业务域、五子包与基础设施）。 */
export const ALLOWED_COMMIT_SCOPES = new Set([
  "repo",
  "monorepo",
  "desktop",
  "ui",
  "game-assets",
  "stage3d",
  "logger",
  "asset-extractor",
  "multi-launch",
  "live-reader",
  "reader",
  "probes",
  "workbench",
  "soul",
  "soul-calc",
  "soul-discard",
  "realm-card",
  "lineup",
  "desktop-pet",
  "settings",
  "theme",
  "installer",
  "release",
  "docs",
  "standards",
  "lint",
  "ci",
]);

/** 校验结果。 */
export interface CommitValidationResult {
  /** 是否合规。 */
  readonly ok: boolean;
  /** 不合规时的明确错误说明。 */
  readonly reason?: string;
}

/**
 * 校验单条提交首行是否符合仓库 Conventional Commits 规范。
 * @param rawMessage 完整提交信息（可包含正文与注释行）。
 * @returns 校验结果。
 */
export function validateCommitMessage(
  rawMessage: string,
): CommitValidationResult {
  const firstLine =
    rawMessage
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0 && !line.startsWith("#")) ?? "";

  if (!firstLine) {
    return { ok: false, reason: "提交信息为空。" };
  }
  if (/^(?:Merge |Revert )/.test(firstLine)) {
    return { ok: true };
  }
  const match = /^([a-z]+)\(([a-z0-9-]+)\): (.+)$/.exec(firstLine);
  if (!match) {
    return {
      ok: false,
      reason: `首行格式必须为 <type>(<scope>): <中文简述>，实际为：${firstLine}`,
    };
  }
  const [, type, scope, subject] = match;
  if (!ALLOWED_COMMIT_TYPES.has(type!)) {
    return { ok: false, reason: `不支持的提交类型「${type}」。` };
  }
  if (!ALLOWED_COMMIT_SCOPES.has(scope!)) {
    return { ok: false, reason: `未登记的提交范围「${scope}」。` };
  }
  if (!/[\u4e00-\u9fff]/.test(subject!)) {
    return { ok: false, reason: "提交简述必须使用中文说明。" };
  }
  if ([...subject!].length > 50) {
    return {
      ok: false,
      reason: `提交简述超过 50 字上限（当前 ${[...subject!].length} 字）。`,
    };
  }
  if (/[。.!！?？]$/.test(subject!)) {
    return { ok: false, reason: "提交简述末尾禁止加句号或标点。" };
  }
  return { ok: true };
}

if (import.meta.main) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const arg = process.argv[2];
  let message: string;
  if (!arg) {
    message = execFileSync("git", ["log", "-1", "--pretty=%B"], {
      cwd: root,
      encoding: "utf8",
    });
  } else if (existsSync(arg)) {
    message = readFileSync(arg, "utf8");
  } else {
    message = arg;
  }
  const result = validateCommitMessage(message);
  if (!result.ok) {
    console.error(`[verify-commit-msg] 校验失败：${result.reason}`);
    process.exit(1);
  }
  console.info("[verify-commit-msg] 提交信息格式校验通过。");
}
