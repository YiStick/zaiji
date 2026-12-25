/** @file 覆盖整队联合配装结果缓存的编码、严格校验、本地持久化与异常降级分支。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import {
  buildCachedTeamCalculation,
  decodeCachedTeamCalculation,
  teamResultCacheKey,
} from '../src/features/soul-calculator/model/team-result-cache';
import type { TeamSearchOutcome } from '../src/features/soul-calculator/model/team-search';
import {
  clearCachedTeamCalculation,
  readCachedTeamCalculation,
  writeCachedTeamCalculation,
} from '../src/features/soul-calculator/services/team-result-cache-store';

const sampleOutcome: TeamSearchOutcome = {
  allocation: {
    status: 'optimal-in-pools',
    scope: 'candidate-pools',
    visited: 42,
    truncated: false,
    reasons: [],
    rejected: 0,
    limitedPools: 0,
    unboundedTasks: [],
    selected: [
      {
        status: 'valid',
        profileId: 'slot-1',
        snapshotId: 'snap',
        scope: 'panel',
        score: 158,
        reasons: [],
        panel: { ...blankPanel, speed: 158, crit: 1 },
        pieces: [],
        uids: ['u-1'],
      },
    ],
  },
  memberSummaries: [],
  usedResidualExpansion: false,
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(teamResultCacheKey);
});

describe('soul-calculator 整队联合配装结果缓存', () => {
  it('正常读写与清理整队缓存，并安全拒绝结构非法或损坏的缓存载荷', () => {
    const cached = buildCachedTeamCalculation(
      '魂王双人',
      [{ id: 'slot-1', heroId: '355', heroName: '千姬', metric: 'speed' }],
      sampleOutcome,
    );
    expect(writeCachedTeamCalculation(cached)).toBe(true);
    const restored = readCachedTeamCalculation();
    expect(restored?.lineupTitle).toBe('魂王双人');
    expect(restored?.members[0]?.heroName).toBe('千姬');

    clearCachedTeamCalculation();
    expect(readCachedTeamCalculation()).toBeNull();

    for (const bad of [
      null,
      [],
      { ...cached, version: 2 },
      { ...cached, members: [{ id: 'slot-1', heroName: '千姬', metric: 'bad-metric' }] },
      { ...cached, outcome: { ...sampleOutcome, allocation: null } },
    ]) {
      expect(decodeCachedTeamCalculation(bad)).toBeNull();
    }
    localStorage.setItem(teamResultCacheKey, '{broken');
    expect(readCachedTeamCalculation()).toBeNull();
  });

  it('存储关闭或抛错时静默降级不阻塞主流程', () => {
    const cached = buildCachedTeamCalculation('测试队', [], sampleOutcome);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(writeCachedTeamCalculation(cached)).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readCachedTeamCalculation()).toBeNull();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => clearCachedTeamCalculation()).not.toThrow();
  });
});
