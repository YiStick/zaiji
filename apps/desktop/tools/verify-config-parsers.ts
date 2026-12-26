/** @file 零第三方依赖的 Vite 配置词法/结构解析与 Cargo.toml 全依赖表解析器（供未安装 node_modules 的 CI 预检门禁直接运行）。 */

/** 判断未知值是否为普通字典对象。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** JS/TS 轻量词法单元。 */
interface JsToken {
  readonly kind: 'ident' | 'string' | 'punct' | 'other';
  readonly value: string;
}

const OPEN_TO_CLOSE: Readonly<Record<string, string>> = { '{': '}', '[': ']', '(': ')' };

/** 判断当前 `/` 是否处于正则表达式字面量起始上下文（而非除法运算符）。 */
function canStartRegex(prev: JsToken | undefined): boolean {
  if (!prev) return true;
  if (prev.kind === 'punct') return '([{,:;=!&|?+-*~^%<>'.includes(prev.value);
  return (
    prev.kind === 'ident' && /^(?:return|typeof|void|delete|throw|case|in|of)$/.test(prev.value)
  );
}

/** 扫描并跳过单行正则表达式字面量，返回结束后的下一字符偏移。 */
function skipRegexLiteral(source: string, startAfterSlash: number): number {
  let i = startAfterSlash;
  let inClass = false;
  while (i < source.length && source[i] !== '\n') {
    const c = source[i]!;
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) {
      i += 1;
      while (i < source.length && /[a-z]/i.test(source[i]!)) i += 1;
      return i;
    }
    i += 1;
  }
  return i;
}

/** 对 TS/JS 配置源码执行词法扫描：剥离行/块注释与正则字面量，隔离字符串字面量与结构标点。 */
function tokenizeJsConfig(source: string): JsToken[] {
  const tokens: JsToken[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (/\s/.test(ch)) {
      i += 1;
    } else if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i += 1;
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
    } else if (ch === '/' && canStartRegex(tokens[tokens.length - 1])) {
      i = skipRegexLiteral(source, i + 1);
      tokens.push({ kind: 'other', value: '' });
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      let val = '';
      let hasInterp = false;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') {
          val += source[i + 1] ?? '';
          i += 2;
        } else {
          if (quote === '`' && source[i] === '$' && source[i + 1] === '{') hasInterp = true;
          val += source[i]!;
          i += 1;
        }
      }
      i += 1;
      tokens.push(hasInterp ? { kind: 'other', value: '' } : { kind: 'string', value: val });
    } else if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < source.length && /[A-Za-z0-9_$]/.test(source[end]!)) end += 1;
      tokens.push({ kind: 'ident', value: source.slice(i, end) });
      i = end;
    } else if ('{}[]():,.;='.includes(ch)) {
      tokens.push({ kind: 'punct', value: ch });
      i += 1;
    } else {
      tokens.push({ kind: 'other', value: ch });
      i += 1;
    }
  }
  return tokens;
}

/** 查找配对闭合括号下标；未闭合时返回 -1。 */
function findMatchingClose(tokens: readonly JsToken[], openIdx: number): number {
  const openCh = tokens[openIdx]?.value ?? '';
  const closeCh = OPEN_TO_CLOSE[openCh];
  if (!closeCh) return -1;
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i += 1) {
    const t = tokens[i]!;
    if (t.kind === 'punct' && t.value === openCh) depth += 1;
    else if (t.kind === 'punct' && t.value === closeCh && --depth === 0) return i;
  }
  return -1;
}

/** 判断指定位置是否为对象字面量顶层属性键（前驱为 `{` 或 `,`，自身为目标名且后随 `:`）。 */
function isObjectPropertyKey(tokens: readonly JsToken[], idx: number, key: string): boolean {
  const prev = tokens[idx - 1];
  const cur = tokens[idx];
  const colon = tokens[idx + 1];
  return (
    prev?.kind === 'punct' &&
    (prev.value === '{' || prev.value === ',') &&
    (cur?.kind === 'ident' || cur?.kind === 'string') &&
    cur.value === key &&
    colon?.kind === 'punct' &&
    colon.value === ':'
  );
}

/** 零外部依赖词法/结构化提取 `vite.config.ts` 中 `optimizeDeps.exclude` 字符串字面量集合。 */
export function extractViteOptimizeExclude(source: string): Set<string> | null {
  const tokens = tokenizeJsConfig(source);
  for (let i = 1; i < tokens.length - 2; i += 1) {
    if (!isObjectPropertyKey(tokens, i, 'optimizeDeps')) continue;
    if (tokens[i + 2]?.kind !== 'punct' || tokens[i + 2]?.value !== '{') continue;
    const objClose = findMatchingClose(tokens, i + 2);
    if (objClose < 0) return null;

    for (let j = i + 3; j < objClose; j += 1) {
      const tok = tokens[j]!;
      if (tok.kind === 'punct' && OPEN_TO_CLOSE[tok.value]) {
        const nestedClose = findMatchingClose(tokens, j);
        if (nestedClose < 0) return null;
        j = nestedClose;
        continue;
      }
      if (!isObjectPropertyKey(tokens, j, 'exclude')) continue;
      if (tokens[j + 2]?.kind !== 'punct' || tokens[j + 2]?.value !== '[') return null;
      const arrClose = findMatchingClose(tokens, j + 2);
      if (arrClose < 0) return null;

      const items = new Set<string>();
      for (let k = j + 3; k < arrClose; k += 1) {
        const elem = tokens[k]!;
        if (elem.kind === 'punct' && OPEN_TO_CLOSE[elem.value]) {
          const skipTo = findMatchingClose(tokens, k);
          if (skipTo < 0) return null;
          k = skipTo;
        } else if (
          elem.kind === 'string' &&
          tokens[k - 1]?.kind === 'punct' &&
          (tokens[k - 1]!.value === '[' || tokens[k - 1]!.value === ',')
        ) {
          items.add(elem.value);
        }
      }
      return items;
    }
  }
  return null;
}

/** 检查 Cargo.toml 所有依赖表（含 `[target.*.dependencies]` 与子表头 `[*.dependencies.tauri*]`）是否依赖 tauri。 */
export function cargoTomlDependsOnTauri(rawToml: string): boolean {
  let inDepTable = false;
  for (const rawLine of rawToml.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const headerMatch = /^\[([^\]]+)\]$/.exec(line);
    if (headerMatch) {
      const header = headerMatch[1]!.trim().toLowerCase();
      if (/(?:^|\.)(?:dev-|build-)?dependencies\.tauri(?:[-_][a-z0-9_-]+)?(?:\.|$)/.test(header)) {
        return true;
      }
      inDepTable = /(?:^|\.)(?:dev-|build-)?dependencies$/.test(header);
      continue;
    }
    if (inDepTable && /^(?:["']?tauri(?:[-_][a-z0-9_-]+)?["']?)\s*=/.test(line.toLowerCase())) {
      return true;
    }
    if (inDepTable && /package\s*=\s*["']tauri(?:[-_][a-z0-9_-]+)?["']/i.test(line)) {
      return true;
    }
  }
  return false;
}
