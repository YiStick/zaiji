/** @file 渲染后 NSIS 脚本固实 LZMA 压缩词法/条件分支安全审计（零第三方依赖）。 */
import { ok } from 'node:assert/strict';

/**
 * 按状态机剥离 NSIS 块注释（/* ... *\/）与引号外行注释（; / #），保留字符串字面量语义。
 * @param script NSIS 脚本全文。
 * @returns 剥离注释后的逻辑行数组。
 */
export function stripNsisComments(script: string): string[] {
  const out: string[] = [];
  let line = '';
  let quote: '"' | "'" | '`' | null = null;
  let inBlock = false;
  for (let i = 0; i < script.length; i++) {
    const ch = script[i];
    const next = script[i + 1];
    if (inBlock) {
      if (ch === '*' && next === '/') {
        inBlock = false;
        i += 1;
      } else if (ch === '\n') {
        out.push(line.trim());
        line = '';
      }
      continue;
    }
    if (ch === '\r') continue;
    if (ch === '\n') {
      out.push(line.trim());
      line = '';
      quote = null;
      continue;
    }
    if (quote) {
      if (ch === '$' && next === '\\' && script[i + 2] === quote) {
        line += ch + next + script[i + 2];
        i += 2;
      } else if (ch === '$' && next === '$') {
        line += '$$';
        i += 1;
      } else {
        line += ch;
        if (ch === quote) quote = null;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlock = true;
      i += 1;
      continue;
    }
    if (ch === ';' || ch === '#') {
      while (i + 1 < script.length && script[i + 1] !== '\n') i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    line += ch;
  }
  out.push(line.trim());
  return out.filter(Boolean);
}

/** 合法的固实 LZMA 压缩指令（支持可选 /FINAL 与多种 NSIS 引号风格）。 */
const VALID_SOLID_LZMA =
  /^SetCompressor\s+(?:\/FINAL\s+\/SOLID|\/SOLID(?:\s+\/FINAL)?)\s+(?:"lzma"|'lzma'|`lzma`|lzma)$/i;
/** Tauri 上游模板的恒假无压缩分支头：!if "lzma" == "none"。 */
const DEAD_NONE_IF = /^!if\s+(?:"lzma"|'lzma'|`lzma`|lzma)\s*==\s*(?:"none"|'none'|`none`|none)$/i;

/**
 * 审计渲染后的 NSIS 脚本是否启用了生效的固实 LZMA 压缩，拦截块注释伪造、SetCompress off 与死分支绕过。
 * @param script 渲染后的 installer.nsi 全文。
 * @returns 违规说明列表；空数组表示通过。
 */
export function auditNsisLzmaScript(script: string): string[] {
  const lines = stripNsisComments(script);
  const violations: string[] = [];
  const activeCompressors: string[] = [];
  // 分支状态栈：'dead-then' 表示处于恒假 !if "lzma" == "none" 的 then 段，'live-else' 为其 !else 段。
  const branchStack: ('dead-then' | 'live-else' | 'other')[] = [];

  for (const line of lines) {
    if (/^!if(?:def|ndef|macrodef|macrondef)?\b/i.test(line)) {
      branchStack.push(DEAD_NONE_IF.test(line) ? 'dead-then' : 'other');
      continue;
    }
    if (/^!else\b/i.test(line)) {
      const top = branchStack.length > 0 ? branchStack[branchStack.length - 1] : undefined;
      if (top === 'dead-then' && /^!else$/i.test(line))
        branchStack[branchStack.length - 1] = 'live-else';
      else if (top === 'dead-then' || top === 'live-else')
        branchStack[branchStack.length - 1] = 'other';
      continue;
    }
    if (/^!endif\b/i.test(line)) {
      branchStack.pop();
      continue;
    }

    const inDeadThen = branchStack.includes('dead-then');
    if (/^SetCompress\s+(?:"off"|'off'|`off`|off)(?:\s|$)/i.test(line)) {
      if (!inDeadThen) {
        violations.push(`installer.nsi 包含生效的 SetCompress off 指令，严禁无压缩打包：${line}`);
      }
      continue;
    }
    if (/^SetCompressor\b/i.test(line)) {
      if (inDeadThen) continue;
      if (branchStack.some((state) => state === 'other')) {
        violations.push(
          `SetCompressor 位于未证实生效的条件分支中，请确保顶层或 lzma 分支执行：${line}`,
        );
        continue;
      }
      activeCompressors.push(line);
      if (!VALID_SOLID_LZMA.test(line)) {
        violations.push(`installer.nsi 必须使用 SetCompressor /SOLID "lzma"，实际为：${line}`);
      }
    }
  }

  if (activeCompressors.length === 0 && violations.length === 0) {
    violations.push('渲染后的 installer.nsi 缺少生效的 SetCompressor /SOLID "lzma" 指令。');
  }
  return violations;
}

/**
 * 断言渲染后的 NSIS 脚本启用了生效的固实 LZMA 压缩。
 * @param script 渲染后的 installer.nsi 全文。
 */
export function assertNsisLzmaScript(script: string): void {
  const violations = auditNsisLzmaScript(script);
  ok(violations.length === 0, violations.join('\n'));
}
