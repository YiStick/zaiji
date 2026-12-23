/** @file 覆盖满级整理防抖缓存与阵容交接 sessionStorage/事件通道的全部读写与降级分支。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLineupHandoff,
  consumeLineupHandoff,
  publishLineupHandoff,
  readLineupHandoff,
  subscribeLineupHandoff,
} from '../../src/features/soul-calculator/services/lineup-handoff';
import { defaultRuleDiscardFilters } from '../../src/features/soul-discard/model/rule-preset-filter';
import {
  clearDiscardResultCache,
  flushDiscardResultCache,
  readDiscardResultCache,
  updateDiscardResultCacheState,
  writeDiscardResultCache,
} from '../../src/features/soul-discard/services/discard-result-cache';
import type { DiscardResultCacheEntry } from '../../src/features/soul-discard/services/discard-result-cache';

/** 构造合法的满级整理结果缓存条目。@param accountKey 账号键。@param analyzedAt 时间戳。@returns 整理缓存条目。 */
function makeDiscardEntry(accountKey: string, analyzedAt: number): DiscardResultCacheEntry {
  return {
    version: 1,
    accountKey,
    capturedAt: '2026-11-30T00:00:00Z',
    snapshotSignature: 's1',
    presetId: 'p1',
    presetName: '测试规则',
    presetSignature: 'ps1',
    analyzedAt,
    rows: [
      { status: 'keep', uid: 'k1' } as unknown as DiscardResultCacheEntry['rows'][number],
      { status: 'candidate', uid: 'c1' } as unknown as DiscardResultCacheEntry['rows'][number],
    ],
    summary: {
      total: 2,
      candidate: 1,
      keep: 1,
      needsData: 0,
      excluded: 0,
    } as unknown as DiscardResultCacheEntry['summary'],
    manualKeptIds: [],
    selectedIds: [],
    filters: { ...defaultRuleDiscardFilters },
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearDiscardResultCache();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('discard-result-cache 与 lineup-handoff 通道', () => {
  it('discard-result-cache 覆盖写入压缩、多账号截断、防抖刷新与损坏 JSON 容错', () => {
    vi.useFakeTimers();
    expect(readDiscardResultCache('')).toBeNull();
    writeDiscardResultCache(makeDiscardEntry('none', 1));
    for (let i = 1; i <= 4; i++) {
      writeDiscardResultCache(makeDiscardEntry(`d-${i}`, i * 100));
    }
    updateDiscardResultCacheState('missing', {
      manualKeptIds: [],
      selectedIds: [],
      filters: defaultRuleDiscardFilters,
    });
    updateDiscardResultCacheState('d-4', {
      manualKeptIds: ['c1'],
      selectedIds: ['c1'],
      filters: defaultRuleDiscardFilters,
    });
    vi.advanceTimersByTime(350);
    window.dispatchEvent(new Event('pagehide'));
    flushDiscardResultCache();

    clearDiscardResultCache('d-1');
    expect(readDiscardResultCache('d-4')?.manualKeptIds).toEqual(['c1']);
    localStorage.setItem('zaiji-soul-discard-cache-v1', '{broken');
    expect(readDiscardResultCache('d-unknown')).toBeNull();
    clearDiscardResultCache();
  });

  it('lineup-handoff 覆盖发布、订阅、读取、消费与非法载荷拦截', () => {
    const received: string[] = [];
    const unsubscribe = subscribeLineupHandoff((payload) => received.push(payload.lineupTitle));
    expect(publishLineupHandoff({} as never)).toBe(false);
    const valid = {
      version: 1 as const,
      source: 'lineup-configurations' as const,
      createdAt: '2026-11-30T00:00:00Z',
      lineupTitle: '魂土双修',
      mode: 'single' as const,
      relations: [],
      members: [
        {
          id: 'm1',
          heroName: '阿修罗',
          star: 6,
          level: 40,
          awake: 'awake' as const,
          metric: 'damage' as const,
          constraints: [],
          sets: [],
          setGroups: [],
          mainAttrs: {},
          maxLevel: true,
          sixStarOnly: true,
          unequippedOnly: false,
          excludeInPlan: false,
          damageBonusMode: 'panel' as const,
        },
      ],
    };
    expect(publishLineupHandoff(valid)).toBe(true);
    expect(received).toEqual(['魂土双修']);
    expect(readLineupHandoff()?.lineupTitle).toBe('魂土双修');
    expect(consumeLineupHandoff()?.lineupTitle).toBe('魂土双修');
    expect(readLineupHandoff()).toBeNull();
    clearLineupHandoff();
    unsubscribe();
  });
});
