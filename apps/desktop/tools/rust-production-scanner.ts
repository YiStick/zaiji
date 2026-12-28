/** @file 词法感知的 Rust 生产代码扫描器：跨行跟踪块注释、原始字符串与字符字面量，字符级精准剥离 `#[cfg(test)]` 作用域。 */

/** 单行已剥离注释与字面量的 Rust 生产代码记录。 */
export interface ProductionRustLine {
  readonly lineNo: number;
  readonly raw: string;
  readonly trimmed: string;
  readonly code: string;
}

const RUST_CHAR_LITERAL_RE = /^'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|.)|[^'\\\r\n])'/;
const RUST_RAW_STRING_OPEN_RE = /^(?:b?r|cr)(#*)(")/;
const CFG_TEST_ATTR_RE = /^#\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*/;
const ITEM_MODIFIER_RE =
  /^(?:pub(?:\s*\([^)]*\))?|const(?=\s+(?:unsafe\b|async\b|extern\b|fn\b))|unsafe|async|default|extern(?:\s+fn\b)?)\b/;

interface RustLexerState {
  blockCommentDepth: number;
  inNormalString: boolean;
  rawStringHashes: number | null;
}

interface CfgTestSkipper {
  active: boolean;
  attrDepth: number;
  decided: boolean;
  semiOnly: boolean;
  groupDepth: number;
  braceDepth: number;
}

const IDLE_SKIPPER: Readonly<CfgTestSkipper> = {
  active: false,
  attrDepth: 0,
  decided: false,
  semiOnly: false,
  groupDepth: 0,
  braceDepth: 0,
};

/** 扫描单行 Rust 源码，产出剥离字面量与注释后的纯代码骨架。 */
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
      } else i += 1;
      continue;
    }
    if (state.inNormalString) {
      if (ch === '\\') i += 2;
      else if (ch === '"') {
        state.inNormalString = false;
        out += ' ';
        i += 1;
      } else i += 1;
      continue;
    }
    if (state.rawStringHashes !== null) {
      if (ch === '"') {
        let hashes = 0;
        while (hashes < state.rawStringHashes && line[i + 1 + hashes] === '#') hashes += 1;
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
    const atBoundary = i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]!);
    if (atBoundary && (ch === 'r' || ch === 'b' || ch === 'c')) {
      const rawMatch = RUST_RAW_STRING_OPEN_RE.exec(line.slice(i));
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
      const byteChar =
        ch === 'b' && next === "'" ? RUST_CHAR_LITERAL_RE.exec(line.slice(i + 1)) : null;
      if (byteChar) {
        out += ' ';
        i += 1 + byteChar[0].length;
        continue;
      }
    }
    const charMatch = ch === "'" ? RUST_CHAR_LITERAL_RE.exec(line.slice(i)) : null;
    if (ch === '"') {
      state.inNormalString = true;
      out += ' ';
      i += 1;
    } else if (charMatch) {
      out += ' ';
      i += charMatch[0].length;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** 字符级推进 `#[cfg(test)]` 条目状态机，返回该行尾部尚未被消费的剩余生产代码。 */
function consumeCfgTestItem(code: string, s: CfgTestSkipper): string {
  let i = 0;
  while (i < code.length) {
    const ch = code[i]!;
    if (s.attrDepth > 0) {
      if (ch === '[') s.attrDepth += 1;
      else if (ch === ']') s.attrDepth -= 1;
      i += 1;
      continue;
    }
    if (!s.decided && s.groupDepth === 0 && s.braceDepth === 0) {
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === '#' && (code[i + 1] === '[' || (code[i + 1] === '!' && code[i + 2] === '['))) {
        s.attrDepth = 1;
        i += code[i + 1] === '!' ? 3 : 2;
        continue;
      }
      const rest = code.slice(i);
      const visMod = ITEM_MODIFIER_RE.exec(rest);
      if (visMod && !/^extern\s+crate\b/.test(rest)) {
        if (visMod[0].endsWith('fn')) s.decided = true;
        i += visMod[0].length;
        continue;
      }
      s.decided = true;
      s.semiOnly = /^(?:const|static|type|use|extern\s+crate)\b/.test(rest);
    }
    if (ch === '(' || ch === '[') s.groupDepth += 1;
    else if (ch === ')' || ch === ']') s.groupDepth = Math.max(0, s.groupDepth - 1);
    else if (ch === '{' && s.groupDepth === 0) s.braceDepth += 1;
    else if (ch === '}' && s.groupDepth === 0) {
      s.braceDepth = Math.max(0, s.braceDepth - 1);
      if (s.braceDepth === 0 && !s.semiOnly) {
        Object.assign(s, IDLE_SKIPPER);
        return code.slice(i + 1).trim();
      }
    } else if (ch === ';' && s.groupDepth === 0 && s.braceDepth === 0) {
      Object.assign(s, IDLE_SKIPPER);
      return code.slice(i + 1).trim();
    }
    i += 1;
  }
  return '';
}

/** 扫描整份 Rust 源码，精准剥离所有 `#[cfg(test)]` 修饰项与测试模块，保留全部生产代码行。 */
export function scanProductionRustLines(source: string): readonly ProductionRustLine[] {
  const rawLines = source.split(/\r?\n/);
  const lexState: RustLexerState = {
    blockCommentDepth: 0,
    inNormalString: false,
    rawStringHashes: null,
  };
  const skipper: CfgTestSkipper = { ...IDLE_SKIPPER };
  const result: ProductionRustLine[] = [];

  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index]!;
    let code = lexRustLine(raw, lexState).trim();
    if (skipper.active) {
      code = consumeCfgTestItem(code, skipper);
      if (!code) continue;
    }
    let cfgMatch = CFG_TEST_ATTR_RE.exec(code);
    while (cfgMatch) {
      skipper.active = true;
      code = consumeCfgTestItem(code.slice(cfgMatch[0].length), skipper);
      cfgMatch = !skipper.active && code ? CFG_TEST_ATTR_RE.exec(code) : null;
    }
    if (!code) continue;
    result.push({ lineNo: index + 1, raw, trimmed: raw.trim(), code });
  }
  return result;
}
