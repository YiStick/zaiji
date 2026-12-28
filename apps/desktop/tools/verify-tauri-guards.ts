/** @file Tauri 原生层三大静态门禁：命令窗口 ACL 100% 显式分级、后台线程 UI 调用防死锁、AppData 安全目录原语检查。 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scanProductionRustLines } from './rust-production-scanner.ts';
import {
  DEFAULT_TAURI_GUARDS_BASELINE,
  type TauriGuardsBaseline,
} from './verify-tauri-guards-baseline.ts';

/** Tauri 静态护栏单条违规记录。 */
export interface TauriGuardViolation {
  readonly file: string;
  readonly reason: string;
}

const COMMAND_ATTR_HEAD_RE = /#\[\s*(?:::)?(?:tauri::)?command\b/g;
const EXPLICIT_WINDOW_ACL_RE =
  /\b(?:require_main_window|check_main_window_label|require_main_or_pet_window|require_main_or_fengmo_window|require_pet|require_pet_or_fengmo_window)\s*\(|\bwindow\s*\.\s*label\s*\(\s*\)\s*(?:==|!=)/;
const OFF_THREAD_SCOPE_RE =
  /\bimpl\b[^{;]*\b(?:MultiEventSink|EventSink)\b|\b(?:(?:thread|tokio|async_runtime)::spawn|spawn_blocking)\s*\(|\.\s*spawn\s*\(\s*(?:move\b|async\b|\|)/g;
const SYNC_WINDOW_UI_CALL_RE = /\.\s*(?:show|unminimize|set_focus|destroy|hide|close)\s*\(/g;
const RUN_ON_MAIN_THREAD_RE = /\.\s*run_on_main_thread\s*\(/g;
const BARE_DIR_CREATE_RE = /\bcreate_dir_all\b|\bDirBuilder\b/g;

/** 从指定偏移起读取配对括号 `openCh..closeCh` 内部片段及闭合位置。 */
function sliceBalancedGroup(
  code: string,
  startFrom: number,
  openCh: '{' | '(' | '[',
  closeCh: '}' | ')' | ']',
): { readonly content: string; readonly endIdx: number } | null {
  const openIdx = code.indexOf(openCh, startFrom);
  if (openIdx < 0) return null;
  let depth = 1;
  let idx = openIdx + 1;
  while (idx < code.length && depth > 0) {
    if (code[idx] === openCh) depth += 1;
    else if (code[idx] === closeCh) depth -= 1;
    idx += 1;
  }
  return depth === 0 ? { content: code.slice(openIdx + 1, idx - 1), endIdx: idx } : null;
}

/** 从 `#[command...]` 属性起点精确提取被修饰函数的名称与真实函数体（免疫泛型 `<F: Fn()>` 与返回类型 `[u8; { N }]`）。 */
function parseCommandFnAfterAttr(
  code: string,
  attrHashIdx: number,
): { readonly fnName: string; readonly body: string; readonly endIdx: number } | null {
  let cursor = attrHashIdx;
  while (cursor < code.length) {
    while (cursor < code.length && /\s/.test(code[cursor]!)) cursor += 1;
    if (code[cursor] === '#' && code[cursor + 1] === '[') {
      const attr = sliceBalancedGroup(code, cursor + 1, '[', ']');
      if (!attr) return null;
      cursor = attr.endIdx;
      continue;
    }
    break;
  }
  const fnHead = /^(?:pub(?:\s*\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)/.exec(
    code.slice(cursor),
  );
  if (!fnHead) return null;
  cursor += fnHead[0].length;
  while (cursor < code.length && /\s/.test(code[cursor]!)) cursor += 1;
  if (code[cursor] === '<') {
    let gDepth = 1;
    cursor += 1;
    while (cursor < code.length && gDepth > 0) {
      if (code[cursor] === '-' && code[cursor + 1] === '>') cursor += 2;
      else {
        if (code[cursor] === '<') gDepth += 1;
        else if (code[cursor] === '>') gDepth -= 1;
        cursor += 1;
      }
    }
  }
  const params = sliceBalancedGroup(code, cursor, '(', ')');
  if (!params) return null;
  let scan = params.endIdx;
  let [pDepth, bDepth] = [0, 0];
  while (scan < code.length) {
    const ch = code[scan]!;
    if (ch === '(') pDepth += 1;
    else if (ch === ')') pDepth = Math.max(0, pDepth - 1);
    else if (ch === '[') bDepth += 1;
    else if (ch === ']') bDepth = Math.max(0, bDepth - 1);
    else if (ch === '{' && pDepth === 0 && bDepth === 0) {
      const body = sliceBalancedGroup(code, scan, '{', '}');
      return body ? { fnName: fnHead[1]!, body: body.content, endIdx: body.endIdx } : null;
    }
    scan += 1;
  }
  return null;
}

/** 挖除已安全包裹在 `.run_on_main_thread(...)` 异步投递闭包内的代码片段。 */
function stripMainThreadDispatchedClosures(block: string): string {
  let clean = block;
  RUN_ON_MAIN_THREAD_RE.lastIndex = 0;
  let match = RUN_ON_MAIN_THREAD_RE.exec(clean);
  while (match) {
    const group = sliceBalancedGroup(clean, match.index + match[0].length - 1, '(', ')');
    if (!group) break;
    clean = `${clean.slice(0, match.index)} ${clean.slice(group.endIdx)}`;
    RUN_ON_MAIN_THREAD_RE.lastIndex = 0;
    match = RUN_ON_MAIN_THREAD_RE.exec(clean);
  }
  return clean;
}

/** 审计单份 `src-tauri/src` 生产 Rust 源码的窗口 ACL、UI 线程死锁与裸 `create_dir_all` / `DirBuilder` 风险。 */
export function auditTauriSourceGuards(
  relPath: string,
  source: string,
  baseline: TauriGuardsBaseline = DEFAULT_TAURI_GUARDS_BASELINE,
): readonly TauriGuardViolation[] {
  const violations: TauriGuardViolation[] = [];
  const prodCode = scanProductionRustLines(source)
    .map((line) => line.code)
    .join('\n');

  COMMAND_ATTR_HEAD_RE.lastIndex = 0;
  let cmdMatch = COMMAND_ATTR_HEAD_RE.exec(prodCode);
  while (cmdMatch) {
    const parsed = parseCommandFnAfterAttr(prodCode, cmdMatch.index);
    if (parsed) {
      const hasGuard = EXPLICIT_WINDOW_ACL_RE.test(parsed.body);
      if (
        !hasGuard &&
        !baseline.sharedReadonlyCommands.has(parsed.fnName) &&
        !baseline.legacyPendingAclCommands.has(parsed.fnName)
      ) {
        violations.push({
          file: relPath,
          reason: `Tauri 命令 \`${parsed.fnName}\` 缺少显式窗口权限校验（须调用 require_main_window / require_main_or_pet_window / require_main_or_fengmo_window / require_pet，或经审计登记入 SHARED_READONLY_TAURI_COMMANDS）。`,
        });
      }
      COMMAND_ATTR_HEAD_RE.lastIndex = parsed.endIdx;
    }
    cmdMatch = COMMAND_ATTR_HEAD_RE.exec(prodCode);
  }

  let offThreadUiCalls = 0;
  OFF_THREAD_SCOPE_RE.lastIndex = 0;
  let scopeMatch = OFF_THREAD_SCOPE_RE.exec(prodCode);
  while (scopeMatch) {
    const parenIdx = scopeMatch[0].indexOf('(');
    const isParenCall = parenIdx >= 0;
    const group = sliceBalancedGroup(
      prodCode,
      isParenCall ? scopeMatch.index + parenIdx : scopeMatch.index + scopeMatch[0].length,
      isParenCall ? '(' : '{',
      isParenCall ? ')' : '}',
    );
    if (group) {
      const hits = stripMainThreadDispatchedClosures(group.content).match(SYNC_WINDOW_UI_CALL_RE);
      if (hits) offThreadUiCalls += hits.length;
      OFF_THREAD_SCOPE_RE.lastIndex = group.endIdx;
    }
    scopeMatch = OFF_THREAD_SCOPE_RE.exec(prodCode);
  }
  const allowedOffThread = baseline.legacyOffThreadWindowSyncQuota[relPath] ?? 0;
  if (offThreadUiCalls > allowedOffThread) {
    violations.push({
      file: relPath,
      reason: `后台线程或 EventSink 直接调用了同步阻塞主线程的窗口 UI 方法（当前 ${offThreadUiCalls}，上限 ${allowedOffThread}），请改用 \`run_on_main_thread\` 异步投递防退出 AB-BA 死锁。`,
    });
  }

  if (!relPath.endsWith('/win_security.rs')) {
    const createDirHits = prodCode.match(BARE_DIR_CREATE_RE)?.length ?? 0;
    const allowedCreateDir = baseline.legacyCreateDirAllQuota[relPath] ?? 0;
    if (createDirHits > allowedCreateDir) {
      violations.push({
        file: relPath,
        reason: `禁止在 Tauri 宿主模块新增裸 \`create_dir_all\` 或 \`DirBuilder\`（当前 ${createDirHits}，上限 ${allowedCreateDir}），请统一使用 \`ensure_safe_local_dir\` 或 \`ensure_admin_locked_dir\`。`,
      });
    }
  }
  return violations;
}

/** 批量审计全仓 `apps/desktop/src-tauri/src/` 下所有生产 `.rs` 文件的三大 Tauri 物理护栏。 */
export function auditTauriStaticGuards(
  root: string,
  files: readonly string[],
  baseline: TauriGuardsBaseline = DEFAULT_TAURI_GUARDS_BASELINE,
): readonly TauriGuardViolation[] {
  const violations: TauriGuardViolation[] = [];
  for (const rawFile of files) {
    const file = rawFile.replaceAll('\\', '/');
    if (
      !file.startsWith('apps/desktop/src-tauri/src/') ||
      !file.endsWith('.rs') ||
      /(?:^|\/|[_-])tests?\.rs$|_tests?_|test_window|fixture/i.test(file)
    )
      continue;
    const abs = resolve(root, file);
    if (!existsSync(abs)) continue;
    violations.push(...auditTauriSourceGuards(file, readFileSync(abs, 'utf8'), baseline));
  }
  return violations;
}
