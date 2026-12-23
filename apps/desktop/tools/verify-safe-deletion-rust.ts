/** @file 提取生产 Rust 源码中的非测试代码行，精准跳过内联或单行 `#[cfg(test)]` 而不致盲后续生产代码。 */

/** 剥离 Rust 字符串字面量、字符字面量与行尾 `//` 注释，防止 `"https://..."` 或 `'}'` 干扰分号与花括号计数。 */
function stripRustLiteralsAndLineComment(trimmed: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    const next = trimmed[i + 1];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "'" && (next === '\\' || trimmed[i + 2] === "'")) {
      i += next === '\\' ? 3 : 2;
      continue;
    }
    out += ch;
  }
  return out;
}

/** 计算已剥离字面量与注释的单行 Rust 代码中的花括号净深度变化。 */
function braceDelta(code: string): number {
  let delta = 0;
  for (const ch of code) {
    if (ch === '{') delta += 1;
    else if (ch === '}') delta -= 1;
  }
  return delta;
}

/**
 * 过滤 Rust 源码中的 `#[cfg(test)]` 单条声明与内联测试模块，仅返回需要门禁审计的生产行与 1-based 行号。
 * @param lines 原始源码行数组。
 * @returns 仅包含生产代码行的 `{ lineNo, trimmed }` 列表。
 */
export function collectProductionRustLines(
  lines: readonly string[],
): readonly { readonly lineNo: number; readonly trimmed: string }[] {
  const result: { readonly lineNo: number; readonly trimmed: string }[] = [];
  let pending = false;
  let braceDepth = 0;

  for (let index = 0; index < lines.length; index++) {
    const trimmed = lines[index]!.trim();
    const code = stripRustLiteralsAndLineComment(trimmed).trim();
    if (braceDepth > 0) {
      braceDepth = Math.max(0, braceDepth + braceDelta(code));
      continue;
    }
    if (pending) {
      if (!code || /^#\[/.test(code)) continue;
      if (code.includes('{')) {
        braceDepth = Math.max(0, braceDelta(code));
        pending = false;
      } else if (code.includes(';')) {
        pending = false;
      }
      continue;
    }
    if (/^#\[cfg\(test\)\]/.test(code)) {
      const rest = code.replace(/^#\[cfg\(test\)\]\s*/, '');
      if (rest.includes('{')) braceDepth = Math.max(0, braceDelta(rest));
      else if (!rest.includes(';')) pending = true;
      continue;
    }
    result.push({ lineNo: index + 1, trimmed });
  }
  return result;
}
