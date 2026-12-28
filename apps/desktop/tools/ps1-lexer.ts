/** @file 单遍词法感知 PowerShell 扫描器：对齐官方词法状态机，覆盖智能引号、Here-String、`$(...)`、`${...}`、表达式/参数 `#` 边界与反引号转义。 */

type LexMode =
  'code' | 'block-comment' | 'single-quote' | 'double-quote' | 'here-single' | 'here-double';
type StmtState = 'start' | 'cmd' | 'expr' | 'arg';

type StackFrame = [
  ret: 'double-quote' | 'here-double',
  depth: number,
  buf: string,
  wasTok: boolean,
  stmt: StmtState,
  parens: StmtState[],
];

const BRACED_VAR_RE = /^\$\{(?:`[\s\S]|[^`}])*\}?/;
const LINE_CONT_RE = /^[ \t]*(?:\r|\n|$)/;
const QUOTE_MODES = [
  ['double-quote', 'single-quote'],
  ['here-double', 'here-single'],
] as const;

const isSq = (c?: string): boolean =>
  c === "'" || (c !== undefined && c >= '\u2018' && c <= '\u201B');
const isDq = (c?: string): boolean =>
  c === '"' || (c !== undefined && c >= '\u201C' && c <= '\u201E');

/** 生成字符串闭合后写入 `maskedForSafety` 的安全掩码 Token。 */
function buildMaskedStringToken(content: string, hasSubexpr: boolean): string {
  const nl = content.match(/\n/g)?.join('') ?? '';
  if (!hasSubexpr && !nl && /^stop$/i.test(content.trim())) return "'Stop'";
  const cleanCmd = content.replace(/`/g, '').trim();
  if (/^(?:Microsoft\.PowerShell\.Utility\\)?(?:Invoke-Expression|iex)$/i.test(cleanCmd)) {
    return `'Invoke-Expression'${nl}`;
  }
  return `'${nl}'`;
}

/** 单遍词法扫描 PowerShell 源码，同时产出安全声明骨架与去注释原始代码。 */
export function lexPowerShell(source: string): {
  readonly maskedForSafety: string;
  readonly uncommentedRaw: string;
} {
  const src = source.replace(/\r\n/g, '\n');
  const stack: StackFrame[] = [];
  let [parenStack, mode, stmtState]: [StmtState[], LexMode, StmtState] = [[], 'code', 'start'];
  let [atTokStart, justClosedStrTok, lineCont, strWasTok] = [true, false, false, true];
  let [safetyOut, rawOut, strContent, strHasSubexpr, i] = ['', '', '', false, 0];

  while (i < src.length) {
    const ch = src[i]!;
    const next = src[i + 1];

    if (mode === 'block-comment') {
      const close = ch === '#' && next === '>';
      if (close) {
        mode = 'code';
        atTokStart = true;
      }
      if (close || ch === '\n') {
        safetyOut += close ? ' ' : '\n';
        rawOut += close ? ' ' : '\n';
      }
      i += close ? 2 : 1;
      continue;
    }

    if (mode !== 'code') {
      const isHere = mode === 'here-single' || mode === 'here-double';
      const isSingle = mode === 'single-quote' || mode === 'here-single';
      const matchQuote = isSingle ? isSq(ch) : isDq(ch);
      const nextSame = isSingle ? isSq(next) : isDq(next);
      const hereClose = isHere && (i === 0 || src[i - 1] === '\n') && matchQuote && next === '@';
      const closeLen = hereClose ? 2 : !isHere && matchQuote && !nextSame ? 1 : 0;

      if (closeLen > 0) {
        safetyOut += buildMaskedStringToken(strContent, strHasSubexpr);
        rawOut += closeLen === 2 ? `${ch}@` : ch;
        strContent = '';
        strHasSubexpr = false;
        atTokStart = false;
        justClosedStrTok = isHere || strWasTok;
        mode = 'code';
        i += closeLen;
      } else if (!isHere && matchQuote) {
        rawOut += ch + next!;
        strContent += isSingle ? "''" : '""';
        i += 2;
      } else if (!isSingle && ch === '`' && next !== undefined) {
        rawOut += ch + next;
        strContent += next === '\n' ? '\n' : isHere ? ' ' : next;
        i += 2;
      } else if (!isSingle && ch === '$' && next === '(') {
        const ret = isHere ? 'here-double' : 'double-quote';
        stack.push([ret, 1, strContent, strWasTok, stmtState, parenStack]);
        parenStack = [];
        strContent = '';
        mode = 'code';
        stmtState = 'start';
        atTokStart = true;
        justClosedStrTok = false;
        safetyOut += ' (';
        rawOut += '$(';
        i += 2;
      } else {
        rawOut += ch;
        strContent += ch;
        i += 1;
      }
      continue;
    }

    const topSub = stack[stack.length - 1];
    if (topSub && ch === '(') topSub[1] += 1;
    else if (topSub && ch === ')' && --topSub[1] === 0) {
      [mode, , strContent, strWasTok, stmtState, parenStack] = stack.pop()!;
      strHasSubexpr = true;
      safetyOut += ') ';
      rawOut += ')';
      i += 1;
      continue;
    }

    const atEol = src[i + 2] === undefined || src[i + 2] === '\n';
    const openHere = atTokStart && ch === '@' && (isSq(next) || isDq(next)) && atEol;
    if (atTokStart && ch === '<' && next === '#') {
      mode = 'block-comment';
      justClosedStrTok = false;
      i += 2;
    } else if (ch === '#' && (atTokStart || justClosedStrTok || stmtState === 'expr')) {
      while (i < src.length && src[i] !== '\n') i += 1;
    } else if (openHere || isSq(ch) || isDq(ch)) {
      if (stmtState === 'start') stmtState = 'expr';
      mode = QUOTE_MODES[openHere ? 1 : 0][isSq(openHere ? next : ch) ? 1 : 0];
      strWasTok = openHere || atTokStart;
      strContent = '';
      strHasSubexpr = false;
      rawOut += openHere ? `@${next!}` : ch;
      i += openHere ? 2 : 1;
    } else if (ch === '$' && next === '{') {
      if (stmtState === 'start') stmtState = 'expr';
      const tok = BRACED_VAR_RE.exec(src.slice(i))![0];
      rawOut += tok;
      safetyOut += `$v${tok.match(/\n/g)?.join('') ?? ''}`;
      atTokStart = false;
      justClosedStrTok = false;
      i += tok.length;
    } else if (ch === '`' && LINE_CONT_RE.test(src.slice(i + 1))) {
      lineCont = true;
      atTokStart = true;
      justClosedStrTok = false;
      safetyOut += ' ';
      rawOut += '`';
      i += 1;
    } else if (ch === '`' && next !== undefined && !/\s/.test(next)) {
      if (stmtState === 'start') stmtState = 'cmd';
      rawOut += ch + next;
      safetyOut += /[A-Za-z0-9_.\\-]/.test(next) ? next : ' ';
      atTokStart = false;
      justClosedStrTok = false;
      i += 2;
    } else {
      const isChainSep = /[;{}|=]/.test(ch) || (ch === '&' && next === '&');
      if (ch === '(') {
        parenStack.push(stmtState);
        stmtState = 'start';
      } else if (ch === ')') {
        const outer = parenStack.pop();
        stmtState = outer === 'arg' || outer === 'cmd' ? 'arg' : 'expr';
      } else if (ch === '\n') {
        if (!lineCont) stmtState = 'start';
        lineCont = false;
      } else if (isChainSep) {
        stmtState = 'start';
      } else if (/\s/.test(ch) && stmtState === 'cmd') {
        stmtState = 'arg';
      } else if (!/[\s,]/.test(ch) && stmtState === 'start') {
        stmtState = /^[$0-9@[+\-!]/.test(ch) ? 'expr' : 'cmd';
      }
      atTokStart = isChainSep || /[\s,()]/.test(ch);
      justClosedStrTok = false;
      safetyOut += ch;
      rawOut += ch;
      i += 1;
    }
  }

  return { maskedForSafety: safetyOut, uncommentedRaw: rawOut };
}
