/**
 * @file Tree Shaking 构建产物清单（dist/.vite/manifest.json）三入口图谱隔离与产物统计审计。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readBuildManifest, staticImports, type ManifestEntry } from '../build-manifest.ts';
import { auditSizeBudgets, type ChunkSizeRecord, type EntryBundleMetrics } from './budgets.ts';
import type { TreeshakeViolation } from './source-audit.ts';

/** 产物清单审计结果汇总。 */
export interface ManifestAuditReport {
  /** dist/assets 下全部 JS 分片总数。 */
  readonly totalJsFiles: number;
  /** dist/assets 下全部 JS 分片总字节数。 */
  readonly totalJsBytes: number;
  /** 三入口各自静态/动态指标。 */
  readonly entries: readonly EntryBundleMetrics[];
  /** 最大单包 Top 5 清单。 */
  readonly topChunks: readonly ChunkSizeRecord[];
  /** 检出的图谱隔离与体积预算违规列表。 */
  readonly violations: readonly TreeshakeViolation[];
}

/** 主窗重型页面标识，严禁静态进入首屏、桌宠静态图谱或逢魔浮窗全图谱。 */
const HEAVY_MAIN_PAGES = [
  'SoulAnalysisPage',
  'GameAssetsPage',
  'SoulDiscardPage',
  'LineupConfigurationsPage',
] as const;

/** 逢魔浮窗全图谱严禁出现的模块特征。 */
const PET_FENGMO_FORBIDDEN_PATTERNS = [
  'three',
  'stage3d',
  'DesktopPet',
  'pet-scene',
  ...HEAVY_MAIN_PAGES,
] as const;

/** 遍历入口可达全图谱（静态 + 动态依赖）。@param key 入口键。@param manifest 清单。@returns 键集合。 */
function allReachableImports(
  key: string,
  manifest: Record<string, ManifestEntry>,
  seen = new Set<string>(),
): Set<string> {
  if (seen.has(key) || !Object.hasOwn(manifest, key)) return seen;
  seen.add(key);
  const entry = manifest[key];
  for (const dep of entry.imports ?? []) allReachableImports(dep, manifest, seen);
  for (const dep of entry.dynamicImports ?? []) allReachableImports(dep, manifest, seen);
  return seen;
}

/** 汇总一组模块键对应的去重 JS 与 CSS 文件总字节数。 */
function measureKeysBytes(
  keys: ReadonlySet<string>,
  manifest: Record<string, ManifestEntry>,
  distDir: string,
): { jsBytes: number; cssBytes: number } {
  const jsFiles = new Set<string>();
  const cssFiles = new Set<string>();
  for (const key of keys) {
    const entry = manifest[key];
    jsFiles.add(entry.file);
    for (const css of entry.css ?? []) cssFiles.add(css);
  }
  const sum = (files: ReadonlySet<string>): number =>
    [...files].reduce((acc, rel) => acc + statSync(join(distDir, rel)).size, 0);
  return { jsBytes: sum(jsFiles), cssBytes: sum(cssFiles) };
}

/** 校验给定模块集合中是否出现违禁键名或产物文件名。 */
function findForbiddenMatches(
  keys: ReadonlySet<string>,
  manifest: Record<string, ManifestEntry>,
  patterns: readonly string[],
): string[] {
  const hits: string[] = [];
  for (const key of keys) {
    const file = manifest[key].file;
    for (const pattern of patterns) {
      const lower = pattern.toLowerCase();
      if (key.toLowerCase().includes(lower) || file.toLowerCase().includes(lower)) {
        hits.push(`${pattern} (key=${key}, file=${file})`);
      }
    }
  }
  return hits;
}

/** 检查一组模块产出的 JS 文件中是否包含指定特征文本（用于核验 dialog-origin 彻底剥离）。 */
function findContentMarker(
  keys: ReadonlySet<string>,
  manifest: Record<string, ManifestEntry>,
  distDir: string,
  marker: string,
): string | null {
  const checked = new Set<string>();
  for (const key of keys) {
    const file = manifest[key].file;
    if (checked.has(file)) continue;
    checked.add(file);
    if (readFileSync(join(distDir, file), 'utf8').includes(marker)) return file;
  }
  return null;
}

/**
 * 审计构建产物清单的三入口图谱隔离、dialog-origin 剥离与体积防回退上限。
 * @param distDir 客户端构建产物目录（apps/desktop/dist）。
 * @returns 全量统计、三入口指标、最大单包清单与违规项。
 */
export function auditBuildManifestTreeshake(distDir: string): ManifestAuditReport {
  const manifestPath = join(distDir, '.vite/manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`未找到构建清单 ${manifestPath}，请先执行 pnpm --dir apps/desktop build`);
  }
  const manifest = readBuildManifest(distDir);
  const violations: TreeshakeViolation[] = [];
  const assetsDir = join(distDir, 'assets');
  const allJsChunks: ChunkSizeRecord[] = readdirSync(assetsDir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({ file: `assets/${name}`, bytes: statSync(join(assetsDir, name)).size }))
    .sort((a, b) => b.bytes - a.bytes);
  const totalJsBytes = allJsChunks.reduce((acc, item) => acc + item.bytes, 0);

  const entryNames = ['index.html', 'pet.html', 'pet-fengmo.html'] as const;
  const staticSets = new Map<string, Set<string>>();
  const reachableSets = new Map<string, Set<string>>();
  const entries: EntryBundleMetrics[] = [];

  for (const entry of entryNames) {
    const st = staticImports(entry, manifest);
    const all = allReachableImports(entry, manifest);
    staticSets.set(entry, st);
    reachableSets.set(entry, all);
    const { jsBytes, cssBytes } = measureKeysBytes(st, manifest, distDir);
    entries.push({
      entry,
      staticChunks: st.size,
      staticJsBytes: jsBytes,
      staticCssBytes: cssBytes,
      directDynamicImports: (manifest[entry].dynamicImports ?? []).length,
      totalReachableChunks: all.size,
    });
  }

  for (const hit of findForbiddenMatches(
    reachableSets.get('pet-fengmo.html')!,
    manifest,
    PET_FENGMO_FORBIDDEN_PATTERNS,
  )) {
    violations.push({
      category: 'manifest-graph',
      target: 'pet-fengmo.html',
      message: `逢魔浮窗全图谱严禁引入违禁模块：${hit}`,
    });
  }
  for (const hit of findForbiddenMatches(staticSets.get('pet.html')!, manifest, [
    ...HEAVY_MAIN_PAGES,
    'dispose-three',
    'pet-scene',
  ])) {
    violations.push({
      category: 'manifest-graph',
      target: 'pet.html',
      message: `桌宠静态图谱严禁提前引入主窗重型页或三维场景：${hit}`,
    });
  }
  for (const hit of findForbiddenMatches(staticSets.get('index.html')!, manifest, [
    ...HEAVY_MAIN_PAGES,
    'dispose-three',
  ])) {
    violations.push({
      category: 'manifest-graph',
      target: 'index.html',
      message: `主窗首屏静态图谱严禁提前同步拉入懒加载重型页或 dispose-three：${hit}`,
    });
  }

  for (const isolatedEntry of ['pet.html', 'pet-fengmo.html'] as const) {
    const leaked = findContentMarker(
      reachableSets.get(isolatedEntry)!,
      manifest,
      distDir,
      '--z-dialog-origin-x',
    );
    if (leaked) {
      violations.push({
        category: 'manifest-graph',
        target: isolatedEntry,
        message: `轻窗口不应引入 dialog-origin.ts，但产物 ${leaked} 包含弹框源点追踪代码`,
      });
    }
  }

  violations.push(...auditSizeBudgets(entries, allJsChunks));
  return {
    totalJsFiles: allJsChunks.length,
    totalJsBytes,
    entries,
    topChunks: allJsChunks.slice(0, 5),
    violations,
  };
}
