/** @file 全矩阵编排器：驱动 23 页 × 3 风格 + 9 色式神抽检 + 3 视口溢出 + 关键交互与可选截图。 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Browser } from 'playwright-core';
import { collectRawContrastSamples, evaluateRawContrastSamples } from './dom-auditors.ts';
import { auditDomGeometry } from './dom-geometry-audit.ts';
import { measureHorizontalOverflow } from './dom-layout-audit.ts';
import { auditScrolledTopbarOcclusion } from './dom-scroll-audit.ts';
import { runInteractionAudits } from './interactions.ts';
import { runJitterAndClsAudit } from './jitter-audit.ts';
import { buildMockSessionPayload } from './mock-bridge-data.ts';
import { installMockTauriSession } from './mock-tauri-init.ts';
import { applyAppearanceInPage, navigateToPage, seedArchivesAndReload } from './page-driver.ts';
import {
  ALL_23_PAGE_IDS,
  AUDIT_VIEWPORTS,
  SCREENSHOT_CORE_PAGES,
  SHIKIGAMI_SPOTCHECK_RECIPES,
  THREE_STYLE_PRESETS,
  type ClientAuditReport,
  type ContrastViolation,
  type GeometryViolation,
  type InteractionResult,
  type OverflowViolation,
} from './types.ts';

/** 识别无头环境下非关键 WebGL/3D 上下文降级警告。 */
function isNonCriticalWebglWarning(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('webgl') ||
    lower.includes('three.') ||
    lower.includes('swiftshader') ||
    lower.includes('gpu') ||
    lower.includes('angle')
  );
}

/**
 * 执行完整真实客户端 23 页 × 3 风格自动化视觉、对比度、溢出与零抖动门禁。
 * @param browser 已启动的无头 Chromium/Edge 实例。
 * @param baseUrl 本地静态服务地址。
 * @param screenshotDir 可选截图导出目录（留空则不写磁盘）。
 * @returns 结构化门禁验收报告。
 */
export async function runFullClientAudit(
  browser: Browser,
  baseUrl: string,
  screenshotDir?: string,
): Promise<ClientAuditReport> {
  const payload = buildMockSessionPayload();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const missingAssets404: string[] = [];
  const ignoredWebglWarnings: string[] = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (isNonCriticalWebglWarning(text)) ignoredWebglWarnings.push(text);
    else consoleErrors.push(text);
  });
  page.on('response', (res) => {
    if (res.status() === 404 && res.url().startsWith(baseUrl)) {
      missingAssets404.push(res.url().slice(baseUrl.length));
    }
  });

  await page.addInitScript(installMockTauriSession, payload);
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForSelector('.app-shell', { timeout: 10000 });
  await seedArchivesAndReload(page, payload);
  if (screenshotDir) mkdirSync(resolve(screenshotDir), { recursive: true });

  let totalTextSamples = 0;
  let minMeasuredContrast = Number.POSITIVE_INFINITY;
  const contrastViolations: ContrastViolation[] = [];
  const overflowViolations: OverflowViolation[] = [];
  const geometryViolations: GeometryViolation[] = [];
  const interactionResults: InteractionResult[] = [];
  const screenshotsSaved: string[] = [];

  const updateMin = (candidate: number | null): void => {
    if (candidate !== null && candidate < minMeasuredContrast) {
      minMeasuredContrast = candidate;
    }
  };

  // 1. 23 页 × 3 设计风格：1440×900 对比度 + 横向溢出 + 可选截图 + 关键交互态
  for (const preset of THREE_STYLE_PRESETS) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await applyAppearanceInPage(page, preset.style, preset.recipeId);
    for (const pageId of ALL_23_PAGE_IDS) {
      await navigateToPage(page, pageId);
      const { samples, isDark } = await collectRawContrastSamples(page);
      const evalRes = evaluateRawContrastSamples(`${pageId} @ ${preset.style}`, samples, isDark);
      totalTextSamples += evalRes.sampledCount;
      updateMin(evalRes.minRatio);
      contrastViolations.push(...evalRes.violations);

      const overflow = await measureHorizontalOverflow(page);
      if (overflow.overflowPx > 1) {
        overflowViolations.push({ viewport: '1440x900', pageId, style: preset.style, ...overflow });
      }
      const geomIssues = await auditDomGeometry(page, `${pageId} @ ${preset.style}`);
      const scrollIssues = await auditScrolledTopbarOcclusion(page, `${pageId} @ ${preset.style}`);
      geometryViolations.push(...geomIssues, ...scrollIssues);
      if (screenshotDir && (SCREENSHOT_CORE_PAGES as readonly string[]).includes(pageId)) {
        const outPath = resolve(screenshotDir, `${pageId}-${preset.style}.png`);
        await page.screenshot({ path: outPath, fullPage: false });
        screenshotsSaved.push(outPath);
      }
    }
    const styleInteractions = await runInteractionAudits(page, preset.style);
    for (const item of styleInteractions) {
      totalTextSamples += item.sampledNodes;
      updateMin(item.minRatio);
      contrastViolations.push(...item.violations);
      interactionResults.push(item);
    }
  }

  // 2. 典型 9 色式神主题抽检（核心 4 页对比度）
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const spot of SHIKIGAMI_SPOTCHECK_RECIPES) {
    await applyAppearanceInPage(page, spot.style, spot.recipeId);
    for (const pageId of ['workbench', 'game-assets', 'settings', 'windows'] as const) {
      await navigateToPage(page, pageId);
      const { samples, isDark } = await collectRawContrastSamples(page);
      const evalRes = evaluateRawContrastSamples(`${pageId} @ ${spot.label}`, samples, isDark);
      totalTextSamples += evalRes.sampledCount;
      updateMin(evalRes.minRatio);
      contrastViolations.push(...evalRes.violations);
    }
  }

  // 3. 1100×800 与 900×720 视口全 23 页横向溢出核验
  await applyAppearanceInPage(page, 'glass', 'system');
  for (const vp of AUDIT_VIEWPORTS.slice(1)) {
    await page.setViewportSize(vp);
    for (const pageId of ALL_23_PAGE_IDS) {
      await navigateToPage(page, pageId);
      const overflow = await measureHorizontalOverflow(page);
      if (overflow.overflowPx > 1) {
        overflowViolations.push({
          viewport: `${vp.width}x${vp.height}`,
          pageId,
          style: 'glass',
          ...overflow,
        });
      }
      const vpGeomIssues = await auditDomGeometry(
        page,
        `${pageId} @ glass(${vp.width}x${vp.height})`,
      );
      const vpScrollIssues = await auditScrolledTopbarOcclusion(
        page,
        `${pageId} @ glass(${vp.width}x${vp.height})`,
      );
      geometryViolations.push(...vpGeomIssues, ...vpScrollIssues);
    }
  }

  // 4. 风格切换与交互零抖动 / CLS 测量
  await page.setViewportSize({ width: 1440, height: 900 });
  const jitterResults = await runJitterAndClsAudit(page);

  await context.close();
  return {
    pagesCount: ALL_23_PAGE_IDS.length,
    stylesChecked: THREE_STYLE_PRESETS.map((p) => p.style),
    shikigamiThemesChecked: SHIKIGAMI_SPOTCHECK_RECIPES.map((s) => s.recipeId),
    viewportsChecked: AUDIT_VIEWPORTS,
    totalTextSamples,
    minMeasuredContrast: Number.isFinite(minMeasuredContrast)
      ? Number(minMeasuredContrast.toFixed(2))
      : null,
    contrastViolations,
    overflowViolations,
    geometryViolations,
    jitterResults,
    interactionResults,
    pageErrors,
    consoleErrors,
    missingAssets404: [...new Set(missingAssets404)],
    ignoredWebglWarnings,
    screenshotsSaved,
  };
}
