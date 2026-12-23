/** @file 覆盖工作台官网公告模型校验、LBS 段落解析、公告同步与进度库异常分支。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractLbsEvents } from '../src/features/workbench/model/official-notice-lbs';
import {
  isOfficialNotice,
  officialNoticeUrl,
} from '../src/features/workbench/model/official-notice';
import { officialNoticeStore } from '../src/features/workbench/services/official-notice-sync';
import {
  loadTaskProgress,
  saveTaskProgress,
} from '../src/features/workbench/services/progress-store';

/** mockInvoke 拦截 Tauri 官网公告抓取命令。 */
const { mockInvoke } = vi.hoisted(() => ({ mockInvoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mockInvoke }));

afterEach(() => {
  mockInvoke.mockReset();
  vi.unstubAllGlobals();
});

describe('工作台官网公告与任务进度持久化分支', () => {
  it('officialNoticeUrl 与 isOfficialNotice 覆盖无效日期、非法 lbsEvents 条目及边界字段', () => {
    expect(
      officialNoticeUrl('https://yys.163.com/news/update/20261399/23024_123456.html'),
    ).toBeNull();
    const validBase = {
      url: 'https://yys.163.com/news/update/20261201/23024_123456.html',
      published: '2026-12-01',
      maintenance: '2026-12-02',
      title: '12月2日维护更新公告',
      activities: [],
      lbsEvents: [],
    };
    expect(isOfficialNotice(validBase)).toBe(true);
    expect(isOfficialNotice({ ...validBase, lbsEvents: [null] })).toBe(false);
    expect(
      isOfficialNotice({ ...validBase, lbsEvents: [{ title: '', start: '2026-12-02' }] }),
    ).toBe(false);
    expect(
      isOfficialNotice({
        ...validBase,
        lbsEvents: [{ title: 'LBS活动', start: '2026-12-05', end: '2026-12-01', locations: [] }],
      }),
    ).toBe(false);
    expect(
      isOfficialNotice({
        ...validBase,
        lbsEvents: [{ title: 'LBS活动', start: '2026-12-02', locations: [], detail: '' }],
      }),
    ).toBe(false);
    expect(isOfficialNotice({ ...validBase, title: '' })).toBe(false);
  });

  it('extractLbsEvents 覆盖单日、同月简写日期、换段地点行及附注 detail 透出', () => {
    const paragraphs = [
      [
        '1.「LBS鬼王」现世妖约线下活动开启！',
        '※活动时间：12月5日-8日',
        '※活动地点：',
        '上海静安大悦城北座中庭',
        '※参与可得限定头像框',
      ],
      ['2.「LBS现世鬼王」单日快闪活动', '※开放时间：12月10日', '※地点：全国指定门店'],
    ];
    const events = extractLbsEvents(paragraphs, '2026-12-02');
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events[0].start).toBe('2026-12-05');
    expect(events[0].end).toBe('2026-12-08');
    expect(events[0].locations).toContain('上海静安大悦城北座中庭');
    expect(events[1].start).toBe('2026-12-10');
    expect(events[1].end).toBeUndefined();
    expect(events[1].detail).toBeTruthy();
  });

  it('officialNoticeStore.refresh 覆盖目录非字符串、未找到公告及正文格式不完整分支', async () => {
    mockInvoke.mockResolvedValueOnce(123);
    await officialNoticeStore.refresh(true);
    expect(officialNoticeStore.getSnapshot().phase).toBe('failed');

    mockInvoke
      .mockResolvedValueOnce(
        '<a href="https://yys.163.com/news/update/20261201/23024_999999.html">2026年12月2日维护更新公告</a>',
      )
      .mockResolvedValueOnce('<html><body><p>无效正文</p></body></html>');
    await officialNoticeStore.refresh(true);
    expect(officialNoticeStore.getSnapshot().phase).toBe('failed');
  });

  it('progress-store 覆盖 IndexedDB onerror、onblocked、transaction.onabort 与 transaction.onerror', async () => {
    /** 1) open onerror */
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { onerror?: () => void; error?: Error } = { error: new Error('open fail') };
        queueMicrotask(() => req.onerror?.());
        return req;
      },
    });
    await expect(loadTaskProgress('1:1')).rejects.toThrow(/open fail/);

    /** 2) open onblocked */
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { onblocked?: () => void } = {};
        queueMicrotask(() => req.onblocked?.());
        return req;
      },
    });
    await expect(loadTaskProgress('1:1')).rejects.toThrow(/其他窗口占用/);

    /** 3) transaction onerror + onabort */
    const close = vi.fn();
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { onsuccess?: () => void; result?: unknown } = {};
        const tx: {
          objectStore: () => { put: () => Record<string, unknown> };
          onabort?: () => void;
          onerror?: () => void;
          error?: Error;
        } = {
          error: new Error('tx-abort'),
          objectStore: () => ({
            put: () => {
              queueMicrotask(() => {
                tx.onerror?.();
                tx.onabort?.();
              });
              return {};
            },
          }),
        };
        req.result = { transaction: () => tx, close };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });
    await expect(
      saveTaskProgress('1:1', {
        version: 1,
        daily: { date: '2026-12-01', checked: [] },
        weekly: { date: '2026-11-30', checked: [] },
      }),
    ).rejects.toThrow(/tx-abort/);
    expect(close).toHaveBeenCalled();
  });
});
