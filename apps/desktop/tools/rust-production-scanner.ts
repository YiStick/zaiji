/** @file 词法感知的 Rust 生产代码扫描器：跨行跟踪块注释、原始字符串与字符字面量，精准剥离 `#[cfg(test)]` 作用域。 */

/** 单行已剥离注释与字面量的 Rust 生产代码记录。 */
export interface ProductionRustLine {
  /** 1-based 原始源码行号。 */
  readonly lineNo: number;
  /** 原始行文本（保留注释供 SAFETY 契约回溯）。 */
  readonly raw: string;
  /** 去除首尾空白的原始行。 */
  readonly trimmed: string;
  /** 剥离块注释、行注释、字符串与字符字面量后的纯代码骨架（字面量位置替换为空格以防粘连标识符）。 */
  readonly code: string;
}

/** 匹配合法的单个 Rust 字符字面量（含 `\x7f`、`\u{7FFF}` 转义），严格区分 `'a` 生命周期标注。 */
const RUST_CHAR_LITERAL_RE = /^'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|.)|[^'\\\r\n])'/;

/** 匹配原始字符串前缀 `r"..."`、`r#"..."#`、`br#"..."#`、`cr#"..."#`（不吞普通标识符 `raw`）。 */
const RUST_RAW_STRING_OPEN_RE = /^(?:b?r|cr)(#*)(")/;

/** 词法状态机跨行上下文。 */
interface RustLexerState {
  blockCommentDepth: number;
  inNormalString: boolean;
  rawStringHashes: number | null;
}

/** 在跨行状态机中扫描单行 Rust 源码，产出剥离字面量与注释后的纯代码串。 */
function lexRustLine(line: string, state: RustLexerState): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    const ch = line[i]!;
    const next = line[i + 1];

    if (state.blockCommentDepth > 0) {
      if (ch === '/' && next === '*') {
        state.blockCommentDepth += 1;
        i += 2;
      } else if (ch === '*' && next === '/') {
        state.blockCommentDepth -= 1;
        out += ' ';
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (state.inNormalString) {
      if (ch === '\\') {
        i += 2;
      } else if (ch === '"') {
        state.inNormalString = false;
        out += ' ';
        i += 1;
      } else {
        i += 1;
      }
      continue;
    }

    if (state.rawStringHashes !== null) {
      if (ch === '"') {
        let hashes = 0;
        while (hashes < state.rawStringHashes && line[i + 1 + hashes] === '#') {
          hashes += 1;
        }
        if (hashes === state.rawStringHashes) {
          i += 1 + hashes;
          state.rawStringHashes = null;
          out += ' ';
          continue;
        }
      }
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') break;
    if (ch === '/' && next === '*') {
      state.blockCommentDepth = 1;
      i += 2;
      continue;
    }

    // 仅在非标识符续接位置尝试匹配 r#"..."# / b"..." / c"..." 前缀。
    const prev = i > 0 ? line[i - 1]! : '';
    const atIdentBoundary = !/[A-Za-z0-9_]/.test(prev);
    if (atIdentBoundary && (ch === 'r' || ch === 'b' || ch === 'c')) {
      const rest = line.slice(i);
      const rawMatch = RUST_RAW_STRING_OPEN_RE.exec(rest);
      if (rawMatch) {
        state.rawStringHashes = rawMatch[1]!.length;
        out += ' ';
        i += rawMatch[0].length;
        continue;
      }
      if ((ch === 'b' || ch === 'c') && next === '"') {
        state.inNormalString = true;
        out += ' ';
        i += 2;
        continue;
      }
      if (ch === 'b' && next === "'") {
        const byteChar = RUST_CHAR_LITERAL_RE.exec(line.slice(i + 1));
        if (byteChar) {
          out += ' ';
          i += 1 + byteChar[0].length;
          continue;
        }
      }
    }

    if (ch === '"') {
      state.inNormalString = true;
      out += ' ';
      i += 1;
      continue;
    }

    if (ch === "'") {
      const charMatch = RUST_CHAR_LITERAL_RE.exec(line.slice(i));
      if (charMatch) {
        out += ' ';
        i += charMatch[0].length;
        continue;
      }
    }

    out += ch;
    i += 1;
  }
  return out;
}

/** 计算纯代码骨架中的花括号净增量。 */
function braceDelta(code: string): number {
  let delta = 0;
  for (const ch of code) {
    if (ch === '{') delta += 1;
    else if (ch === '}') delta -= 1;
  }
  return delta;
}

/**
 * 扫描整份 Rust 源码，精准剥离所有 `#[cfg(test)]` 修饰项与测试模块，保留全部生产代码行。
 * @param source 完整 Rust 源文件文本。
 * @returns 生产代码行列表。
 */
export function scanProductionRustLines(source: string): readonly ProductionRustLine[] {
  const rawLines = source.split(/\r?\n/);
  const lexState: RustLexerState = {
    blockCommentDepth: 0,
    inNormalString: false,
    rawStringHashes: null,
  };
  const result: ProductionRustLine[] = [];
  let pendingCfgTest = false;
  let testBraceDepth = 0;

  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index]!;
    const trimmed = raw.trim();
    const code = lexRustLine(raw, lexState).trim();

    if (testBraceDepth > 0) {
      testBraceDepth = Math.max(0, testBraceDepth + braceDelta(code));
      continue;
    }
    if (pendingCfgTest) {
      if (!code || /^#!?(?:\[|$)/.test(code)) continue;
      if (code.includes('{')) {
        testBraceDepth = Math.max(0, braceDelta(code));
        pendingCfgTest = false;
      } else if (code.includes(';')) {
        pendingCfgTest = false;
      }
      continue;
    }
    if (/^#\[\s*cfg\s*\(\s*test\s*\)\s*\]/.test(code)) {
      const rest = code.replace(/^#\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*/, '');
      if (rest.includes('{')) {
        testBraceDepth = Math.max(0, braceDelta(rest));
      } else if (!rest.includes(';')) {
        pendingCfgTest = true;
      }
      continue;
    }
    result.push({ lineNo: index + 1, raw, trimmed, code });
  }
  return result;
}
