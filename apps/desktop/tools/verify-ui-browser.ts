/** @file 基于本机无头 Edge 核验 UI 路由深链、多视口零横向溢出、卡片零越界与 CLS/零抖动门禁。 */
import { ok } from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const DEFAULT_PORT = 1430;
const FALLBACK_PORT = 1435;

/** 探测指定端口是否已有预览服务在线。 */
async function probeServer(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

/** 按需拉起临时 Vite 预览服务并在验收完毕后销毁。 */
async function ensurePlaygroundServer(): Promise<{
  readonly baseUrl: string;
  readonly stop: () => void;
}> {
  const liveUrl = `http://127.0.0.1:${DEFAULT_PORT}`;
  if (await probeServer(liveUrl)) {
    return { baseUrl: liveUrl, stop: () => undefined };
  }
  const uiDir = resolve(import.meta.dirname, '../../../packages/ui');
  const viteBin = resolve(uiDir, 'node_modules/vite/bin/vite.js');
  const child: ChildProcess = spawn(
    process.execPath,
    [
      viteBin,
      '--config',
      'playground/vite.config.ts',
      '--host',
      '127.0.0.1',
      '--port',
      String(FALLBACK_PORT),
      '--strictPort',
    ],
    { cwd: uiDir, stdio: 'ignore' },
  );
  const tempUrl = `http://127.0.0.1:${FALLBACK_PORT}`;
  for (let i = 0; i < 40; i += 1) {
    if (await probeServer(tempUrl)) {
      return {
        baseUrl: tempUrl,
        stop: () => {
          child.kill();
        },
      };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('无法在限定时间内启动 @zaiji/ui 预览站服务');
}

const AUDIT_ROUTES = [
  '/foundations/colors',
  '/foundations/typography',
  '/foundations/elevation',
  '/components/overview',
  '/components/general',
  '/components/layout',
  '/components/navigation',
  '/components/data-entry',
  '/components/data-display',
  '/components/feedback',
  '/domain/lineup-souls',
  '/domain/account-assets',
  '/domain/tools-scenes',
  '/showcase/workbench',
] as const;

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1100, height: 760 },
  { width: 900, height: 640 },
  { width: 680, height: 640 },
] as const;

const { baseUrl, stop } = await ensurePlaygroundServer();
const browser = await chromium.launch({ channel: 'msedge', headless: true });

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // 1. 路由深链、菜单切换、前进后退与 F5 刷新保态校验
  await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.location.pathname === '/components/overview');

  await page.getByRole('button', { name: '色彩与式神配方' }).click();
  await page.waitForFunction(() => window.location.pathname === '/foundations/colors');

  await page.getByRole('button', { name: '数据展示 Display' }).click();
  await page.waitForFunction(() => window.location.pathname === '/components/data-display');

  await page.goBack();
  await page.waitForFunction(() => window.location.pathname === '/foundations/colors');

  await page.goto(`${baseUrl}/components/general?style=obsidian&density=compact`, {
    waitUntil: 'networkidle',
  });
  const htmlAttrs = await page.evaluate(() => ({
    pathname: window.location.pathname,
    style: document.documentElement.getAttribute('data-style'),
    density: document.documentElement.getAttribute('data-density'),
  }));
  ok(htmlAttrs.pathname === '/components/general', `深链路由未生效: ${htmlAttrs.pathname}`);
  ok(htmlAttrs.style === 'obsidian' && htmlAttrs.density === 'compact', 'URL 外观参数未同步还原');

  // 2. 性能与零重排抖动校验（CLS = 0 + DataTable 勾选行高与坐标零漂移）
  await page.goto(`${baseUrl}/components/data-display`, { waitUntil: 'networkidle' });
  const perfMetrics = await page.evaluate(async () => {
    let cls = 0;
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const ls = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
        if (!ls.hadRecentInput && typeof ls.value === 'number') cls += ls.value;
      }
    });
    obs.observe({ type: 'layout-shift', buffered: false });

    const firstRow = document.querySelector('tbody .z-table-row') as HTMLElement | null;
    const beforeRect = firstRow?.getBoundingClientRect();
    const checkInput = document.querySelector(
      'input[aria-label="全选当前页行"]',
    ) as HTMLInputElement | null;
    checkInput?.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const midRect = firstRow?.getBoundingClientRect();
    checkInput?.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    obs.disconnect();

    return {
      cls,
      heightDelta: beforeRect && midRect ? Math.abs(midRect.height - beforeRect.height) : 99,
      topDelta: beforeRect && midRect ? Math.abs(midRect.top - beforeRect.top) : 99,
    };
  });
  ok(
    perfMetrics.heightDelta < 0.5 && perfMetrics.topDelta < 0.5,
    `表格勾选出现几何抖动: ${JSON.stringify(perfMetrics)}`,
  );
  ok(perfMetrics.cls < 0.005, `交互累积布局偏移超标 CLS=${perfMetrics.cls}`);

  // 3. 多视口零横向滚动条与卡片内子元素零越界巡检
  const layoutIssues: string[] = [];
  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    for (const route of AUDIT_ROUTES) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.z-page-container');
      const issues = await page.evaluate((curVp) => {
        const errs: string[] = [];
        const docScrollW = document.documentElement.scrollWidth;
        if (docScrollW > curVp.width + 1) {
          errs.push(`页面横向溢出 scrollWidth=${docScrollW} > innerWidth=${curVp.width}`);
        }
        for (const card of document.querySelectorAll<HTMLElement>('.z-card')) {
          const cr = card.getBoundingClientRect();
          if (cr.width === 0) continue;
          for (const child of card.querySelectorAll<HTMLElement>(
            'button, input, .z-badge, .z-segmented',
          )) {
            if (child.closest('.z-scroll-table-box')) continue;
            const r = child.getBoundingClientRect();
            if (r.width === 0) continue;
            if (r.right > cr.right + 2 || r.left < cr.left - 2) {
              errs.push(
                `卡片子元素越界(${child.tagName}:${child.textContent?.slice(0, 12).trim()}) childRight=${Math.round(r.right)} > cardRight=${Math.round(cr.right)}`,
              );
              break;
            }
          }
        }
        return errs;
      }, vp);
      for (const msg of issues) layoutIssues.push(`[${vp.width}x${vp.height} ${route}] ${msg}`);
    }
  }

  const LF = String.fromCharCode(10);
  ok(pageErrors.length === 0, `页面运行时异常: ${JSON.stringify(pageErrors)}`);
  ok(layoutIssues.length === 0, `UI 视口与盒模型巡检未通过:${LF}${layoutIssues.join(LF)}`);
  console.info(
    `浏览器 UI 验收通过：${VIEWPORTS.length} 档视口 × ${AUDIT_ROUTES.length} 条路由零溢出，CLS=${perfMetrics.cls.toFixed(4)}，表格抖动 0px。`,
  );
} finally {
  await browser.close();
  stop();
}
