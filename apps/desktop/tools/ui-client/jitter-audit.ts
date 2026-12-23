/** @file 连续三风格切换与工作台交互零抖动（ΔW/ΔH < 0.5px）与 CLS（< 0.005）探针。 */
import type { Page } from 'playwright-core';
import { captureShellRects, diffShellRects } from './dom-layout-audit.ts';
import { applyAppearanceInPage, navigateToPage } from './page-driver.ts';
import type { AuditStyleId, JitterMeasurement } from './types.ts';

/** 在页面内启动 layout-shift 观察器并重置累计值。 */
async function startClsTracker(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __auditCls?: number; __auditObs?: PerformanceObserver };
    w.__auditObs?.disconnect();
    w.__auditCls = 0;
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const ls = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
        if (!ls.hadRecentInput && typeof ls.value === 'number') {
          w.__auditCls = (w.__auditCls ?? 0) + ls.value;
        }
      }
    });
    obs.observe({ type: 'layout-shift', buffered: false });
    w.__auditObs = obs;
  });
}

/** 停止 layout-shift 观察器并返回本次窗口内的精确 CLS 数值。 */
async function stopAndReadCls(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as { __auditCls?: number; __auditObs?: PerformanceObserver };
    w.__auditObs?.disconnect();
    return Number((w.__auditCls ?? 0).toFixed(5));
  });
}

/**
 * 测量核心页连续切换 glass→obsidian→journal→glass 及工作台交互过程中的尺寸抖动与 CLS。
 * @param page Playwright 页面实例。
 * @returns 逐场景抖动与 CLS 测量报告。
 */
export async function runJitterAndClsAudit(page: Page): Promise<readonly JitterMeasurement[]> {
  const measurements: JitterMeasurement[] = [];

  for (const targetPage of ['workbench', 'game-assets', 'settings'] as const) {
    await navigateToPage(page, targetPage);
    await applyAppearanceInPage(page, 'glass', 'system');
    const baseline = await captureShellRects(page);
    await startClsTracker(page);
    let maxW = 0;
    let maxH = 0;
    const sequence: ReadonlyArray<readonly [AuditStyleId, string]> = [
      ['obsidian', 'system-obsidian'],
      ['journal', 'system-journal'],
      ['glass', 'system'],
    ];
    for (const [st, recipe] of sequence) {
      await applyAppearanceInPage(page, st, recipe);
      const current = await captureShellRects(page);
      const delta = diffShellRects(baseline, current);
      maxW = Math.max(maxW, delta.maxWidthDelta);
      maxH = Math.max(maxH, delta.maxHeightDelta);
    }
    const cls = await stopAndReadCls(page);
    const passed = maxW < 0.5 && maxH < 0.5 && cls < 0.005;
    measurements.push({
      scenario: `style-cycle(${targetPage})`,
      cls,
      maxWidthDelta: maxW,
      maxHeightDelta: maxH,
      passed,
      detail: `ΔW=${maxW}px ΔH=${maxH}px CLS=${cls}`,
    });
  }

  await navigateToPage(page, 'workbench');
  const wbBaseline = await captureShellRects(page);
  await startClsTracker(page);
  const taskRow = page.locator('label.wb-task-row:not([data-disabled="true"])').first();
  if (await taskRow.isVisible().catch(() => false)) {
    await taskRow.click();
    await page.waitForTimeout(160);
    await taskRow.click();
    await page.waitForTimeout(160);
  }
  const wbAfter = await captureShellRects(page);
  const wbDelta = diffShellRects(wbBaseline, wbAfter);
  const wbCls = await stopAndReadCls(page);
  measurements.push({
    scenario: 'workbench-interaction',
    cls: wbCls,
    maxWidthDelta: wbDelta.maxWidthDelta,
    maxHeightDelta: wbDelta.maxHeightDelta,
    passed: wbDelta.maxWidthDelta < 0.5 && wbDelta.maxHeightDelta < 0.5 && wbCls < 0.005,
    detail: `ΔW=${wbDelta.maxWidthDelta}px ΔH=${wbDelta.maxHeightDelta}px CLS=${wbCls}`,
  });

  return measurements;
}
