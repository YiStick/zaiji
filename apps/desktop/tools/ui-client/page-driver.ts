/** @file 页面导航、无刷新外观切换与会话 IndexedDB 档案同步驱动器。 */
import type { Page } from 'playwright-core';
import type { MockBridgeInitPayload } from './mock-tauri-init.ts';
import type { AuditStyleId } from './types.ts';

/** 通过客户端意图总线精确切换页面，等待懒加载骨架屏卸载与两帧稳定渲染；御魂分析自动触发首轮缓存生成。 */
export async function navigateToPage(page: Page, pageId: string): Promise<void> {
  await page.evaluate((targetId) => {
    window.dispatchEvent(
      new CustomEvent('zaiji:client-intent', {
        detail: { type: 'navigate-page', pageId: targetId },
      }),
    );
  }, pageId);
  await page.waitForTimeout(80);
  await page
    .waitForFunction(
      () => {
        const main = document.querySelector('#z-shell-main');
        if (!main) return false;
        if (main.querySelectorAll('[aria-busy="true"]').length > 0) return false;
        for (const el of main.querySelectorAll<HTMLElement>('.content[role="status"]')) {
          if (el.closest('[hidden]')) continue;
          if ((el.textContent ?? '').trim().startsWith('正在加载')) return false;
        }
        return true;
      },
      undefined,
      { timeout: 10000 },
    )
    .catch(() => null);
  if (pageId === 'windows') {
    await page.waitForSelector('.multi-page, .page-frame', { timeout: 2500 }).catch(() => null);
  }
  await page.waitForTimeout(140);
  if (pageId === 'soul-analysis') {
    const startBtn = page.locator('section[aria-label="开始御魂分析"] button').first();
    if (await startBtn.isVisible().catch(() => false)) {
      await startBtn.click();
      await page.waitForSelector('.sa-speed-card-grid', { timeout: 20000 }).catch(() => null);
      await page.waitForTimeout(200);
    }
  }
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** 在当前会话内无刷新切换设计风格与配色配方，并等待根节点 data-style 同步。 */
export async function applyAppearanceInPage(
  page: Page,
  style: AuditStyleId,
  recipeId: string,
): Promise<void> {
  await page.evaluate(
    ({ nextStyle, nextRecipe }) => {
      const key = 'yys-helper.appearance-v2';
      const payload = {
        style: nextStyle,
        recipeId: nextRecipe,
        neutralSurface: 'auto',
        density: 'comfortable',
        radius: 'auto',
        favoriteIds: [],
        customRecipes: [],
        bannerMode: 'auto',
      };
      const serialized = JSON.stringify(payload);
      localStorage.setItem(key, serialized);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: serialized }));
      window.dispatchEvent(new Event('focus'));
    },
    { nextStyle: style, nextRecipe: recipeId },
  );
  await page.waitForFunction(
    (expectedStyle) => document.documentElement.getAttribute('data-style') === expectedStyle,
    style,
    { timeout: 3000 },
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** 确保脱敏档案已写入当前无头浏览器会话 IndexedDB 后重载页面，避免启动竞态读空。 */
export async function seedArchivesAndReload(
  page: Page,
  payload: MockBridgeInitPayload,
): Promise<void> {
  await page.evaluate(async (archives) => {
    await new Promise<void>((done) => {
      const req = indexedDB.open('yys-helper-archives', 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        const store = db.objectStoreNames.contains('snapshots')
          ? req.transaction?.objectStore('snapshots')
          : db.createObjectStore('snapshots', { keyPath: 'id' });
        if (store && !store.indexNames.contains('accountKey')) {
          store.createIndex('accountKey', 'accountKey');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('snapshots', 'readwrite');
        const store = tx.objectStore('snapshots');
        for (const item of archives) store.put(item);
        tx.oncomplete = () => {
          db.close();
          done();
        };
        tx.onabort = () => {
          db.close();
          done();
        };
      };
      req.onerror = () => done();
    });
  }, payload.archives);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.app-shell', { timeout: 10000 });
  await page.waitForTimeout(300);
}
