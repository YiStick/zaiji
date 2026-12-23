/** @file 工作台任务抓手真实鼠标指针拖拽（mouse.move/down/move/up）E2E 验收模块。 */
import type { Page } from 'playwright-core';
import type { AuditStyleId, InteractionResult } from './types.ts';

/** 读取首个工作台任务列表的任务顺序与各项勾选状态快照。 */
async function readTaskListSnapshot(page: Page): Promise<{
  readonly order: readonly string[];
  readonly checkedById: Readonly<Record<string, boolean>>;
}> {
  return page.evaluate(() => {
    const list = document.querySelector('.wb-task-list');
    if (!list) return { order: [], checkedById: {} };
    const order: string[] = [];
    const checkedById: Record<string, boolean> = {};
    for (const row of list.querySelectorAll<HTMLLIElement>('li.wb-task[data-task-id]')) {
      const id = row.dataset.taskId ?? '';
      if (!id) continue;
      order.push(id);
      const box = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
      checkedById[id] = Boolean(box?.checked);
    }
    return { order, checkedById };
  });
}

/**
 * 在 workbench 页使用真实 Playwright 鼠标指针事件拖拽首个任务抓手，验证顺序真实变化且不误触勾选框。
 * @param page Playwright 页面实例（调用前已位于 workbench 页面）。
 * @param style 当前已生效的设计风格。
 * @returns 工作台拖拽交互核验结果。
 */
export async function auditWorkbenchPointerDrag(
  page: Page,
  style: AuditStyleId,
): Promise<InteractionResult> {
  const name = 'WorkbenchTaskPointerDrag';
  const rows = page.locator('.wb-task-list').first().locator('li.wb-task[data-task-id]');
  const rowCount = await rows.count();
  if (rowCount < 2) {
    return {
      name,
      style,
      opened: false,
      sampledNodes: 0,
      minRatio: null,
      violations: [],
      error: `工作台任务行不足 2 项（当前 ${rowCount} 项），无法验证拖拽排序`,
    };
  }

  const firstRow = rows.nth(0);
  const targetRow = rows.nth(rowCount >= 3 ? 2 : 1);
  const handle = firstRow.locator('.wb-task-handle').first();
  if (!(await handle.isVisible().catch(() => false))) {
    return {
      name,
      style,
      opened: false,
      sampledNodes: 0,
      minRatio: null,
      violations: [],
      error: '工作台首个任务未找到可见拖拽抓手 .wb-task-handle',
    };
  }

  await firstRow.scrollIntoViewIfNeeded();
  await targetRow.scrollIntoViewIfNeeded();
  await page.waitForTimeout(100);

  const before = await readTaskListSnapshot(page);
  const handleBox = await handle.boundingBox();
  const targetBox = await targetRow.boundingBox();
  if (!handleBox || !targetBox) {
    return {
      name,
      style,
      opened: false,
      sampledNodes: 0,
      minRatio: null,
      violations: [],
      error: '无法读取任务抓手或目标行的几何坐标',
    };
  }

  const startX = handleBox.x + handleBox.width / 2;
  const startY = handleBox.y + handleBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  // 屏蔽原生 HTML5 dragstart（模拟 Tauri 2 WebView2 拦截原生拖放），确保拖拽排序依赖真实 Pointer Events
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const blocker = (ev: Event): void => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    };
    w.__zaijiAuditDragBlocker = blocker;
    window.addEventListener('dragstart', blocker, true);
  });

  try {
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(endX, endY, { steps: 14 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(240);
  } finally {
    await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      const blocker = w.__zaijiAuditDragBlocker as ((ev: Event) => void) | undefined;
      if (blocker) window.removeEventListener('dragstart', blocker, true);
      delete w.__zaijiAuditDragBlocker;
    });
  }

  const after = await readTaskListSnapshot(page);
  const orderChanged = after.order.join(',') !== before.order.join(',');
  const accidentallyToggled = before.order.filter(
    (id) => before.checkedById[id] !== after.checkedById[id],
  );

  // 清理测试副作用：若发生重排则恢复默认顺序；若误触勾选则还原勾选状态
  const resetBtn = page.locator('.wb-tasks button:has-text("恢复默认")').first();
  if (orderChanged && (await resetBtn.isVisible().catch(() => false))) {
    await resetBtn.click();
    await page.waitForTimeout(160);
  }
  for (const id of accidentallyToggled) {
    const label = page.locator(`li.wb-task[data-task-id="${id}"] label.wb-task-row`).first();
    if (await label.isVisible().catch(() => false)) {
      await label.click();
      await page.waitForTimeout(100);
    }
  }

  const reasons: string[] = [];
  if (!orderChanged) {
    reasons.push(
      `真实指针拖拽抓手后任务顺序未变化（仍为 ${after.order.slice(0, 3).join(' -> ')}）`,
    );
  }
  if (accidentallyToggled.length > 0) {
    reasons.push(`拖拽过程中误触勾选框：${accidentallyToggled.join(', ')}`);
  }

  return {
    name,
    style,
    opened: reasons.length === 0,
    sampledNodes: rowCount,
    minRatio: null,
    violations: [],
    ...(reasons.length > 0 ? { error: reasons.join('；') } : {}),
  };
}
