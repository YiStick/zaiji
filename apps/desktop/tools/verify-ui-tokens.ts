/** @file 检查 Design System 2.0 样式令牌、Z-Index、动效、受控毛玻璃与旧 1.0 令牌清零护栏。 */
import { ok } from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/** 客户端工程根目录，向父级定位 packages/* 子包。 */
const helperRoot = resolve('.');
const CR = String.fromCharCode(13);
const LF = String.fromCharCode(10);
const CRLF = CR + LF;

/** 允许定义底层原始色值、Z-Index 基准与受控毛玻璃令牌的样式目录。 */
const TOKEN_STYLE_DIR = resolve(helperRoot, '../../packages/ui/src/styles').replaceAll(sep, '/');

/** 已被 Design System 2.0 废弃的 1.0 样式令牌前缀与键名，禁止回流。 */
const LEGACY_TOKEN_RE =
  /var\(\s*(--(?:theme|color|field|state|space|font|radius)-[a-z0-9-]+|--control-(?:surface|border|hover))\b/i;

/** 禁止组件样式直接书写无语义的裸 white / black 颜色关键字（防黑曜石暗色模式失效）。 */
const BARE_WHITE_BLACK_RE = /(?<![a-z0-9-])\b(?:white|black)\b(?![a-z0-9-])/i;

/** 递归收集指定目录下匹配扩展名的文件。@param directory 起始目录。@param exts 允许后缀集合。@returns 文件绝对路径数组。 */
function collectFiles(directory: string, exts: readonly string[]): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === 'dist'
        ? []
        : collectFiles(fullPath, exts);
    }
    return exts.some((ext) => entry.name.endsWith(ext)) ? [fullPath] : [];
  });
}

/** 剥离 CSS 块注释并保留原有换行数，便于精准定位违规行号。@param css 原始样式文本。@returns 去注释样式文本。 */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match
      .split(LF)
      .map(() => '')
      .join(LF),
  );
}

/** 收集全仓已合法声明的 --z-* 令牌名集合，用于阻断拼写错误或未定义变量。@returns 合法令牌集合。 */
function collectDefinedZTokens(): ReadonlySet<string> {
  const roots = [
    resolve(helperRoot, '../../packages/ui/src'),
    resolve(helperRoot, '../../packages/game-assets/src'),
    resolve(helperRoot, 'src'),
  ];
  const defined = new Set<string>();
  for (const file of roots.flatMap((dir) => collectFiles(dir, ['.css', '.ts', '.tsx']))) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/['"]?(--z-[a-z0-9-]+)['"]?\s*:/g)) {
      defined.add(match[1]);
    }
  }
  return defined;
}

/** 单条样式护栏违规记录。 */
interface TokenViolation {
  /** 相对 apps/desktop 的文件路径。 */
  readonly file: string;
  /** 1 起始行号。 */
  readonly line: number;
  /** 违反的护栏规则说明。 */
  readonly reason: string;
}

/** 扫描目标覆盖客户端全量源码及运行态 UI、业务资产与 3D 舞台子包（100% 严格零豁免）。 */
const targetDirs = [
  resolve(helperRoot, 'src'),
  resolve(helperRoot, '../../packages/ui/src'),
  resolve(helperRoot, '../../packages/game-assets/src'),
  resolve(helperRoot, '../../packages/stage3d/src'),
];

const definedZTokens = collectDefinedZTokens();
const violations: TokenViolation[] = [];

for (const file of targetDirs.flatMap((dir) => collectFiles(dir, ['.css']))) {
  const normalized = file.replaceAll(sep, '/');
  const isTokenLayerFile = normalized.startsWith(`${TOKEN_STYLE_DIR}/`);
  const isDesignPackageFile = normalized.includes('/packages/');
  const relFile = relative(helperRoot, file).replaceAll(sep, '/');
  const cleanCss = stripCssComments(readFileSync(file, 'utf8').split(CRLF).join(LF));
  const cleanLines = cleanCss.split(LF);

  if (isDesignPackageFile) {
    const transRe = /\btransition\s*:\s*([^;}]+)/gi;
    let tm: RegExpExecArray | null;
    while ((tm = transRe.exec(cleanCss)) !== null) {
      if (/\b(?:width|height|top|left|right|bottom|margin|padding)\b/i.test(tm[1])) {
        const ln = cleanCss.slice(0, tm.index).split(LF).length;
        violations.push({
          file: relFile,
          line: ln,
          reason: '设计系统组件禁止对几何属性做 transition（防重排），请改用 transform / opacity',
        });
      }
    }
    const kfRe = /@keyframes\s+[a-z0-9_-]+\s*\{[\s\S]*?\}\s*\}/gi;
    let km: RegExpExecArray | null;
    while ((km = kfRe.exec(cleanCss)) !== null) {
      if (/\bbox-shadow\s*:/i.test(km[0])) {
        const ln = cleanCss.slice(0, km.index).split(LF).length;
        violations.push({
          file: relFile,
          line: ln,
          reason:
            '禁止在 @keyframes 中逐帧动画化 box-shadow（防高频重绘），请改用 opacity / transform',
        });
      }
    }
  }

  let inReducedMotionOrSolid = false;
  let braceDepth = 0;

  cleanLines.forEach((rawLine, index) => {
    const lineNo = index + 1;
    const line = rawLine.trim();
    if (/prefers-reduced-motion|prefers-reduced-transparency/.test(line)) {
      inReducedMotionOrSolid = true;
      braceDepth = 0;
    }
    for (const ch of line) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (braceDepth === 0) inReducedMotionOrSolid = false;
      }
    }

    if (/\btransition\s*:\s*all\b/i.test(line)) {
      violations.push({ file: relFile, line: lineNo, reason: '禁止使用 transition: all' });
    }
    if (!inReducedMotionOrSolid && line.includes('!important')) {
      violations.push({
        file: relFile,
        line: lineNo,
        reason: '禁止常规样式使用 !important（仅无障碍/省电降级块允许）',
      });
    }
    if (/\[data-theme\s*=/.test(line)) {
      violations.push({
        file: relFile,
        line: lineNo,
        reason: '禁止使用已废弃的 1.0 [data-theme] 选择器，请改用 Design System 2.0 语义令牌',
      });
    }
    const legacyMatch = LEGACY_TOKEN_RE.exec(line);
    if (legacyMatch) {
      violations.push({
        file: relFile,
        line: lineNo,
        reason: `禁止使用已废弃的 1.0 令牌 (${legacyMatch[1]})，须统一改用 --z-* 令牌`,
      });
    }
    for (const zRef of line.matchAll(/var\(\s*(--z-[a-z0-9-]+)\b/g)) {
      if (!definedZTokens.has(zRef[1])) {
        violations.push({
          file: relFile,
          line: lineNo,
          reason: `引用了未定义的 --z-* 令牌 (${zRef[1]})`,
        });
      }
    }
    if (!isTokenLayerFile) {
      if (/\bbackdrop-filter\s*:/i.test(line) && !line.includes('var(--z-glass-')) {
        violations.push({
          file: relFile,
          line: lineNo,
          reason: '禁止组件私自手写 backdrop-filter，须引用受控玻璃令牌',
        });
      }
      const zMatch = /\bz-index\s*:\s*([^;]+);/i.exec(line);
      if (zMatch && !/^(?:0|1|-1|auto|inherit|var\(--z-idx-[a-z0-9-]+\))$/.test(zMatch[1].trim())) {
        violations.push({
          file: relFile,
          line: lineNo,
          reason: `禁止手写裸数值 z-index (${zMatch[1].trim()})，须引用 --z-idx-* 令牌`,
        });
      }
      if (
        /(?:#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\s*\()/.test(line) ||
        BARE_WHITE_BLACK_RE.test(line)
      ) {
        violations.push({
          file: relFile,
          line: lineNo,
          reason: '组件样式禁止硬编码裸色值或 white/black，须引用 --z-* 语义令牌',
        });
      }
    }
  });
}

ok(violations.length === 0, JSON.stringify(violations, null, 2));
console.info('UI 令牌与材质护栏检查通过（已覆盖 1.0 令牌清零、白黑字面量与未定义 --z-* 校验）。');
