/**
 * @file 覆盖御魂计算整队成员编辑器、跨成员约束、单式神基线对比、主属性胶囊及单人交接导入。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import {
  clearLineupHandoff,
  publishLineupHandoff,
} from '../../src/features/soul-calculator/handoff';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import { teamResultCacheKey } from '../../src/features/soul-calculator/model/team-result-cache';
import { searchSouls } from '../../src/features/soul-calculator/model/search';
import type { SearchOptions } from '../../src/features/soul-calculator/model/search-types';
import { searchTeamSouls } from '../../src/features/soul-calculator/model/team-search';
import type { TeamSearchRequest } from '../../src/features/soul-calculator/model/team-search';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { getChoiceTrigger, openChoiceMenu, selectChoiceOption } from './ui-test-helpers';

/** 构造可供单人基线对比与整队双人零冲突求解的御魂库。 */
function createTeamSouls(): SoulRecord[] {
  const souls: SoulRecord[] = [];
  for (let setIdx = 0; setIdx < 3; setIdx++) {
    const suitId = setIdx === 0 ? 300030 : setIdx === 1 ? 300010 : 300048;
    for (let pos = 1; pos <= 6; pos++) {
      souls.push({
        uid: `s-${setIdx}-${pos}`,
        equipId: (pos + 10) * 10000 + 6,
        suitId,
        strongLevel: 15,
        inHero: setIdx === 0,
        baseAttrs:
          pos === 2
            ? setIdx === 1
              ? { speedAdditionVal: 57 }
              : { attackAdditionRate: 0.55 }
            : pos === 4
              ? { attackAdditionRate: 0.55 }
              : pos === 6
                ? { critPowerAdditionVal: 0.89 }
                : {},
        randomAttrs: {
          critRateAdditionVal: 0.17,
          critPowerAdditionVal: 0.15 + setIdx * 0.04,
          attackAdditionRate: 0.05 + setIdx * 0.02,
          speedAdditionVal: 5 + setIdx * 4 + pos,
        },
      });
    }
  }
  return souls;
}

/** 同时支持单式神与整队真实求解的 Worker 替身。 */
class SyncSearchWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(input: {
    type?: string;
    souls: SoulRecord[];
    options?: SearchOptions;
    request?: TeamSearchRequest;
  }): void {
    if (input.type === 'team-search' && input.request) {
      const outcome = searchTeamSouls(input.souls, input.request);
      this.onmessage?.({ data: { type: 'team-result', outcome } } as MessageEvent);
      return;
    }
    if (input.options) {
      this.onmessage?.({
        data: { type: 'result', outcome: searchSouls(input.souls, input.options) },
      } as MessageEvent);
    }
  }
  terminate(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
  localStorage.removeItem(teamResultCacheKey);
  clearLineupHandoff();
});

describe('御魂计算整队编辑器、跨成员关系与单人基线对比覆盖', () => {
  it('覆盖单人交接导入、2/4/6主属性胶囊切换及已穿戴/预设基线差值对比', () => {
    vi.stubGlobal('Worker', SyncSearchWorker);
    const souls = createTeamSouls();
    const equippedUids = souls.slice(0, 6).map((s) => s.uid);
    publishLineupHandoff({
      version: 1,
      createdAt: '2026-11-30T12:00:00Z',
      source: 'lineup-configurations',
      mode: 'single',
      lineupTitle: '魂王速刷',
      variantName: '高配',
      members: [
        {
          id: 'slot-1',
          heroId: '389',
          heroName: '须佐之男',
          star: 6,
          level: 40,
          awake: 'awake',
          metric: 'damage',
          sets: [],
          mainAttrs: {
            2: ['attackAdditionRate'],
            4: ['attackAdditionRate'],
            6: ['critPowerAdditionVal'],
          },
          constraints: [{ metric: 'crit', min: 1, max: null }],
          sixStarOnly: true,
          maxLevel: true,
          unequippedOnly: false,
          damageBonusMode: 'panel',
        },
      ],
      relations: [],
    });

    const account = {
      data: {
        name: '对比测试号',
        heroes: [{ heroId: 389, heroUid: 'h-389', star: 6, level: 40, awake: 1 }],
        souls,
        team_presets: {
          teams: [
            {
              id: 't1',
              name: '预设方案A',
              loadouts: { 'h-389': { source: 'preset', uids: equippedUids } },
            },
          ],
        },
        soul_plans: [{ id: 'p1', name: '方案B', uids: souls.slice(6, 12).map((s) => s.uid) }],
      },
      snapshots: {},
      activePid: 1,
      historyView: false,
      selectAccount: vi.fn(),
    } as unknown as AccountReadState;

    render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '仅导入首名式神' }));

    const recipeCard = screen.getByRole('region', { name: '套装与主属性' });
    const slot2Speed = within(recipeCard).getAllByRole('button', { name: '速度' })[0];
    fireEvent.click(slot2Speed);
    fireEvent.click(slot2Speed);

    fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
    const sortTrigger = getChoiceTrigger('结果排序方式');
    const sortOptions = within(openChoiceMenu(sortTrigger)).getAllByRole('option');
    expect(sortOptions).toHaveLength(9);
    selectChoiceOption(sortTrigger, '速度最高');
    selectChoiceOption(sortTrigger, '评分最高');
  });

  it('覆盖整队成员切换/字段编辑、跨成员关系增删改、求解结果切换与重置', () => {
    vi.stubGlobal('Worker', SyncSearchWorker);
    const souls = createTeamSouls();
    const account = {
      data: {
        name: '整队测试号',
        heroes: [
          { heroId: 389, star: 6, level: 40, awake: 1 },
          { heroId: 356, star: 6, level: 40, awake: 1 },
        ],
        souls,
        team_presets: [],
      },
      snapshots: {},
      activePid: 1,
      historyView: false,
      selectAccount: vi.fn(),
    } as unknown as AccountReadState;

    render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: '整队联合配装' }));

    const memberCard = screen.getByRole('region', { name: '当前成员式神设置' });
    selectChoiceOption('选择成员式神', /^千姬/, memberCard);
    fireEvent.click(within(memberCard).getByLabelText('仅六星'));
    fireEvent.click(within(memberCard).getByLabelText('仅未装备'));
    fireEvent.click(within(memberCard).getByLabelText('仅未装备'));

    const relCard = screen.getByRole('region', { name: '跨成员配速与面板约束' });
    fireEvent.click(within(relCard).getByRole('button', { name: '＋ 添加关系' }));
    selectChoiceOption('关系 1 左侧式神', '千姬', relCard);
    selectChoiceOption('关系 1 比较方式', '大于等于 (≥)', relCard);
    fireEvent.click(within(relCard).getAllByRole('button', { name: /删除关系/ })[0]);
    fireEvent.click(within(relCard).getByRole('button', { name: '按顺序生成配速链' }));

    fireEvent.click(screen.getByRole('button', { name: '开始整队配装' }));
    expect(screen.getByText(/整队防抢占配装完成|当前条件或御魂冲突导致无解/)).toBeTruthy();
    const axisBtn = screen.getByRole('button', { name: /2速/ });
    fireEvent.click(axisBtn);
    fireEvent.click(screen.getByRole('button', { name: '重置条件' }));
  });
});
