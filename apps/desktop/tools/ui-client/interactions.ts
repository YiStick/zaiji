/** @file 客户端 6 项关键交互态实测（SkillTooltip / ChoiceMenu / HelpTooltip / Dialog / 任务勾选 / 真实指针拖拽）。 */
import type { Page } from 'playwright-core';
import { collectRawContrastSamples, evaluateRawContrastSamples } from './dom-auditors.ts';
import { navigateToPage } from './page-driver.ts';
import type { AuditStyleId, InteractionResult } from './types.ts';
import { auditWorkbenchPointerDrag } from './workbench-drag-audit.ts';

/** 核验单个已打开浮层内的全部可见文本对比度。 */
async function auditOverlay(
  page: Page,
  name: string,
  style: AuditStyleId,
  panelSelector: string,
): Promise<InteractionResult> {
  const visible = await page
    .locator(panelSelector)
    .first()
    .isVisible()
    .catch(() => false);
  if (!visible) {
    return {
      name,
      style,
      opened: false,
      sampledNodes: 0,
      minRatio: null,
      violations: [],
      error: `浮层未打开（未匹配可见元素 ${panelSelector}）`,
    };
  }
  const { samples, isDark } = await collectRawContrastSamples(page, panelSelector);
  const res = evaluateRawContrastSamples(`overlay:${name} @ ${style}`, samples, isDark);
  return {
    name,
    style,
    opened: true,
    sampledNodes: res.sampledCount,
    minRatio: res.minRatio,
    violations: res.violations,
  };
}

/** 构造未找到目标触发控件时的失败结果。 */
function missingTrigger(name: string, style: AuditStyleId, error: string): InteractionResult {
  return { name, style, opened: false, sampledNodes: 0, minRatio: null, violations: [], error };
}

/**
 * 执行指定设计风格下的全部 5 项关键交互态实测与浮层对比度强校验。
 * @param page Playwright 页面实例。
 * @param style 当前已生效的设计风格。
 * @returns 5 项交互态核验结果。
 */
export async function runInteractionAudits(
  page: Page,
  style: AuditStyleId,
): Promise<readonly InteractionResult[]> {
  const results: InteractionResult[] = [];

  // 1. SkillList + SkillTooltip（游戏资产页悬停真实式神技能）
  await navigateToPage(page, 'game-assets');
  await page.waitForSelector('.skill-list .skill-item', { timeout: 5000 }).catch(() => null);
  const skillBtn = page.locator('.skill-list .skill-item').first();
  if (await skillBtn.isVisible().catch(() => false)) {
    await skillBtn.hover();
    await page.waitForTimeout(220);
    results.push(
      await auditOverlay(
        page,
        'SkillList+SkillTooltip',
        style,
        '.z-floating-panel[role="tooltip"]',
      ),
    );
    await page.mouse.move(4, 4);
    await page.waitForTimeout(180);
  } else {
    results.push(
      missingTrigger(
        'SkillList+SkillTooltip',
        style,
        'game-assets 页面未找到可悬停的 .skill-list .skill-item',
      ),
    );
  }

  // 2. ChoiceMenu 下拉展开
  const choiceBtn = page.locator('button[aria-haspopup="listbox"]:not([disabled])').first();
  if (await choiceBtn.isVisible().catch(() => false)) {
    await choiceBtn.click();
    await page.waitForTimeout(180);
    results.push(
      await auditOverlay(page, 'ChoiceMenu', style, '.z-choice-menu, .z-choice-menu-panel'),
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(140);
  } else {
    results.push(missingTrigger('ChoiceMenu', style, '未找到可展开的 ChoiceMenu 触发按钮'));
  }

  // 3. HelpTooltip 问号气泡（桌崽页渲染精度说明，悬停触发避免先 hover 开再 click 关）
  await navigateToPage(page, 'desktop-pet');
  await page.waitForTimeout(200);
  const helpBtn = page.locator('button[aria-expanded]:has-text("?")').first();
  if (await helpBtn.isVisible().catch(() => false)) {
    await helpBtn.hover();
    await page.waitForTimeout(220);
    results.push(
      await auditOverlay(page, 'HelpTooltip', style, '.z-floating-panel[role="tooltip"]'),
    );
    await page.mouse.move(4, 4);
    await page.waitForTimeout(180);
  } else {
    results.push(
      missingTrigger('HelpTooltip', style, 'desktop-pet 页面未找到 HelpTooltip 问号触发按钮'),
    );
  }

  // 4. Dialog 打开（客户端连接对话框）
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent('zaiji:client-intent', { detail: { type: 'open-connection-dialog' } }),
    );
  });
  await page.waitForSelector('.z-dialog-panel', { timeout: 4000 }).catch(() => null);
  await page.waitForTimeout(180);
  results.push(await auditOverlay(page, 'Dialog(AccountConnection)', style, '.z-dialog-panel'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);

  // 5. 工作台任务勾选交互验证（点击真实用户交互的 label.wb-task-row，因内部 input 为 pointer-events:none）
  await navigateToPage(page, 'workbench');
  await page
    .waitForSelector('label.wb-task-row:not([data-disabled="true"])', { timeout: 4000 })
    .catch(() => null);
  const taskRow = page.locator('label.wb-task-row:not([data-disabled="true"])').first();
  if (await taskRow.isVisible().catch(() => false)) {
    const taskBox = taskRow.locator('input[type="checkbox"]');
    const beforeChecked = await taskBox.isChecked();
    await taskRow.click();
    await page.waitForTimeout(200);
    const afterChecked = await taskBox.isChecked();
    await taskRow.click();
    await page.waitForTimeout(160);
    results.push({
      name: 'WorkbenchTaskToggle',
      style,
      opened: beforeChecked !== afterChecked,
      sampledNodes: 1,
      minRatio: null,
      violations: [],
      error: beforeChecked === afterChecked ? '点击工作台任务复选框后状态未切换' : undefined,
    });
  } else {
    results.push(missingTrigger('WorkbenchTaskToggle', style, '工作台未找到可勾选的任务复选框'));
  }

  // 6. 工作台任务抓手真实鼠标指针拖拽排序 E2E（验证顺序变化且不误触勾选框）
  results.push(await auditWorkbenchPointerDrag(page, style));

  return results;
}
