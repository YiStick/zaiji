/** @file 真实客户端门禁报告判定与结构化控制台输出格式化器。 */
import type { ClientAuditReport } from './types.ts';

/** 汇总所有门禁维度的达标判定。 */
export interface GateSummary {
  readonly passed: boolean;
  readonly runtimePassed: boolean;
  readonly contrastPassed: boolean;
  readonly overflowPassed: boolean;
  readonly geometryPassed: boolean;
  readonly jitterPassed: boolean;
  readonly interactionsPassed: boolean;
  readonly maxCls: number;
  readonly maxWidthDelta: number;
  readonly maxHeightDelta: number;
}

/**
 * 计算全矩阵门禁是否全部通过，并提取极值指标。
 * @param report 全矩阵执行结果。
 * @returns 分项门禁判定与极值统计。
 */
export function evaluateAuditReport(report: ClientAuditReport): GateSummary {
  const runtimePassed =
    report.pageErrors.length === 0 &&
    report.consoleErrors.length === 0 &&
    report.missingAssets404.length === 0;
  const contrastPassed = report.contrastViolations.length === 0;
  const overflowPassed = report.overflowViolations.length === 0;
  const geometryPassed = report.geometryViolations.length === 0;
  const jitterPassed = report.jitterResults.every((item) => item.passed);
  const interactionsPassed = report.interactionResults.every(
    (item) => item.opened && item.violations.length === 0 && !item.error,
  );
  const maxCls = report.jitterResults.reduce((acc, item) => Math.max(acc, item.cls), 0);
  const maxWidthDelta = report.jitterResults.reduce(
    (acc, item) => Math.max(acc, item.maxWidthDelta),
    0,
  );
  const maxHeightDelta = report.jitterResults.reduce(
    (acc, item) => Math.max(acc, item.maxHeightDelta),
    0,
  );
  return {
    passed:
      runtimePassed &&
      contrastPassed &&
      overflowPassed &&
      geometryPassed &&
      jitterPassed &&
      interactionsPassed,
    runtimePassed,
    contrastPassed,
    overflowPassed,
    geometryPassed,
    jitterPassed,
    interactionsPassed,
    maxCls,
    maxWidthDelta,
    maxHeightDelta,
  };
}

/**
 * 将审计报告格式化为多行结构化文本，包含全量统计与逐条缺陷明细。
 * @param report 完整门禁报告。
 * @param summary 门禁判定汇总。
 * @returns 可直接输出到标准输出/标准错误的报告文本。
 */
export function formatAuditReport(report: ClientAuditReport, summary: GateSummary): string {
  const lines: string[] = [
    '=== 崽记桌面客户端 23 页 × 3 风格自动化视觉与对比度门禁报告 ===',
    `覆盖矩阵：${report.pagesCount} 页 × ${report.stylesChecked.length} 风格(${report.stylesChecked.join('/')}) + 9 色式神抽检(${report.shikigamiThemesChecked.join('/')}) × ${report.viewportsChecked.length} 视口(${report.viewportsChecked.map((v) => `${v.width}x${v.height}`).join('/')})`,
    `文本采样总数：${report.totalTextSamples} | 全场最低实测对比度：${report.minMeasuredContrast ?? 'N/A'}:1`,
    `门禁 1 [零运行时错误]：${summary.runtimePassed ? 'PASS' : 'FAIL'} (pageerror=${report.pageErrors.length}, console.error=${report.consoleErrors.length}, 404=${report.missingAssets404.length}, 忽略WebGL提示=${report.ignoredWebglWarnings.length})`,
    `门禁 2 [WCAG 2.1 对比度]：${summary.contrastPassed ? 'PASS' : 'FAIL'} (违规节点=${report.contrastViolations.length})`,
    `门禁 3 [零抖动与 CLS]：${summary.jitterPassed ? 'PASS' : 'FAIL'} (maxCLS=${summary.maxCls.toFixed(5)}, maxΔW=${summary.maxWidthDelta}px, maxΔH=${summary.maxHeightDelta}px)`,
    `门禁 4 [多视口零溢出]：${summary.overflowPassed ? 'PASS' : 'FAIL'} (溢出项=${report.overflowViolations.length})`,
    `门禁 5 [几何压扁/重叠/双边框/滚动顶栏遮挡]：${summary.geometryPassed ? 'PASS' : 'FAIL'} (违规项=${report.geometryViolations.length})`,
    `关键交互态实测：${summary.interactionsPassed ? 'PASS' : 'FAIL'} (${report.interactionResults.filter((i) => i.opened && !i.error && i.violations.length === 0).length}/${report.interactionResults.length} 通过)`,
  ];

  if (report.screenshotsSaved.length > 0) {
    lines.push(`已导出对比截图：${report.screenshotsSaved.length} 张`);
  }

  if (report.pageErrors.length > 0) {
    lines.push('', '--- [pageerror 明细] ---');
    for (const msg of report.pageErrors) lines.push(`  - ${msg}`);
  }
  if (report.consoleErrors.length > 0) {
    lines.push('', '--- [console.error 明细] ---');
    for (const msg of report.consoleErrors.slice(0, 30)) lines.push(`  - ${msg}`);
  }
  if (report.missingAssets404.length > 0) {
    lines.push('', '--- [本地资源 404 明细] ---');
    for (const url of report.missingAssets404) lines.push(`  - ${url}`);
  }
  if (report.overflowViolations.length > 0) {
    lines.push('', '--- [视口横向溢出明细] ---');
    for (const item of report.overflowViolations) {
      lines.push(
        `  - [${item.viewport} ${item.pageId} @ ${item.style}] scrollWidth=${item.scrollWidth} > clientWidth=${item.clientWidth} (+${item.overflowPx}px)`,
      );
    }
  }
  if (!summary.jitterPassed) {
    lines.push('', '--- [抖动 / CLS 明细] ---');
    for (const item of report.jitterResults) {
      lines.push(`  - [${item.passed ? 'PASS' : 'FAIL'}] ${item.scenario}: ${item.detail}`);
    }
  }
  const failedInteractions = report.interactionResults.filter(
    (item) => !item.opened || item.error || item.violations.length > 0,
  );
  if (failedInteractions.length > 0) {
    lines.push('', '--- [交互态异常明细] ---');
    for (const item of failedInteractions) {
      lines.push(
        `  - [${item.name} @ ${item.style}] opened=${item.opened} samples=${item.sampledNodes} minRatio=${item.minRatio ?? 'N/A'} violations=${item.violations.length}${item.error ? ` err=${item.error}` : ''}`,
      );
    }
  }
  if (report.geometryViolations.length > 0) {
    const grouped = new Map<
      string,
      { readonly sample: (typeof report.geometryViolations)[number]; count: number }
    >();
    for (const v of report.geometryViolations) {
      const key = `${v.kind}|${v.context}|${v.selector}`;
      const existing = grouped.get(key);
      if (existing) existing.count += 1;
      else grouped.set(key, { sample: v, count: 1 });
    }
    lines.push(
      '',
      `--- [几何压扁 / 同级重叠 / 双层边框违规明细（总计 ${report.geometryViolations.length} 项，按页面/选择器去重后共 ${grouped.size} 类）] ---`,
    );
    for (const { sample: v, count } of grouped.values()) {
      lines.push(`  - [${v.kind}][${v.context}] ${v.selector} (×${count}) => ${v.detail}`);
    }
  }
  if (report.contrastViolations.length > 0) {
    const grouped = new Map<
      string,
      { readonly sample: (typeof report.contrastViolations)[number]; count: number }
    >();
    for (const v of report.contrastViolations) {
      const key = `${v.inOverlay ? 'O' : 'B'}|${v.context}|${v.selector}|${v.ratio}|${v.fg}|${v.bg}`;
      const existing = grouped.get(key);
      if (existing) existing.count += 1;
      else grouped.set(key, { sample: v, count: 1 });
    }
    lines.push(
      '',
      `--- [WCAG 2.1 对比度违规明细（总计 ${report.contrastViolations.length} 个节点，按位置/样式去重后共 ${grouped.size} 类）] ---`,
    );
    for (const { sample: v, count } of grouped.values()) {
      const tag = v.inOverlay ? '[浮层]' : '[正文]';
      lines.push(
        `  - ${tag}[${v.context}] ${v.selector} "${v.text}" (×${count}) => ${v.ratio}:1 < ${v.threshold}:1 (${v.fontSizePx}px/${v.fontWeight}, fg=${v.fg}, bg=${v.bg})`,
      );
    }
  }

  return lines.join('\n');
}
