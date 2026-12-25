/** @file 验证游戏新增指标、对怪增伤口径、四项过滤开关、额外属性、99.9%未满暴预警与基线对比。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { SolutionOverviewBar } from '../../src/features/soul-calculator/components/SolutionOverviewBar';
import { resultCacheKey } from '../../src/features/soul-calculator/model/result-cache';
import type {
  SearchOptions,
  SearchOutcome,
} from '../../src/features/soul-calculator/model/search-types';
import { SoulCalculatorPage } from '../../src/features/soul-calculator/SoulCalculatorPage';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { commitNumberInput, getChoiceTrigger, selectChoiceOption } from './ui-test-helpers';

/** 构造六件测试御魂，包含破势4+荒骷髅2。 */
function mockSixSouls(prefix: string, atkBonus = 0.55): SoulRecord[] {
  const suits = [300030, 300030, 300030, 300030, 300052, 300052];
  return suits.map((suitId, idx) => ({
    uid: `${prefix}-${idx + 1}`,
    equipId: (idx + 11) * 10000 + 6,
    suitId,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    singleAttr: suitId === 300052 ? 1 : null,
    baseAttrs: { attackAdditionRate: atkBonus },
    randomAttrs: { critRateAdditionVal: 0.15, critPowerAdditionVal: 0.2 },
  }));
}

const capturedOptions: SearchOptions[] = [];
let nextOutcome: SearchOutcome | null = null;

class CaptureWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(input: { options: SearchOptions }): void {
    capturedOptions.push(input.options);
    if (nextOutcome) {
      this.onmessage?.({ data: { type: 'result', outcome: nextOutcome } } as MessageEvent);
    }
  }
  terminate(): void {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(resultCacheKey);
  capturedOptions.length = 0;
  nextOutcome = null;
});

it('99.9% 伪满暴展示高亮预警，真满暴展示绿色满暴标记并渲染生效套装徽章', () => {
  const pieces = mockSixSouls('near');
  const { rerender } = render(
    <SolutionOverviewBar
      metric="damage"
      result={{
        pieces,
        value: 25600,
        damageMultiplier: 1.54,
        panel: {
          attack: 9500.25,
          hp: 12000,
          defense: 500,
          speed: 128.45,
          crit: 0.999,
          critDamage: 2.7,
          effectHit: 0,
          effectResist: 0,
        },
      }}
    />,
  );
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toContain('未满暴预警');
  expect(alert.textContent).toContain('99.90%');
  expect(alert.textContent).toContain('实战仍会白字');
  expect(screen.getByText('×1.54 对怪增伤')).toBeTruthy();
  expect(screen.getByText('破势 ×4')).toBeTruthy();
  expect(screen.getByText('荒骷髅 首领×2')).toBeTruthy();

  rerender(
    <SolutionOverviewBar
      metric="damage"
      result={{
        pieces,
        value: 26000,
        panel: {
          attack: 9600,
          hp: 12000,
          defense: 500,
          speed: 128.45,
          crit: 1.0012,
          critDamage: 2.71,
          effectHit: 0,
          effectResist: 0,
        },
      }}
    />,
  );
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText(/真满暴 100\.12%/)).toBeTruthy();
});

it('游戏新增指标、对怪增伤开关、四项过滤开关、额外属性与重置条件全部精准传递', () => {
  vi.stubGlobal('Worker', CaptureWorker);
  const baselinePieces = mockSixSouls('base', 0.45);
  const betterPieces = mockSixSouls('best', 0.55);
  const betterEntry = {
    pieces: betterPieces,
    value: 28000,
    damageMultiplier: 1.54,
    panel: {
      attack: 9800,
      hp: 13000,
      defense: 520,
      speed: 131.2,
      crit: 1.01,
      critDamage: 2.8,
      effectHit: 0,
      effectResist: 0,
    },
  };
  nextOutcome = {
    checked: 12,
    truncated: false,
    incomplete: 0,
    result: betterEntry,
    results: [betterEntry],
  };

  const account = {
    data: {
      name: '高练度角色',
      captured_at: '2026-11-30T10:00:00Z',
      souls: [...baselinePieces, ...betterPieces],
      heroes: [{ heroId: 389, heroUid: 'h-susa', star: 6, level: 40, awake: 1 }],
      soul_plans: [
        {
          index: 1,
          name: '旧破荒须佐',
          uids: baselinePieces.map((p) => String(p.uid)),
          bindings: [{ heroUid: 'h-susa', teamId: 't-1' }],
        },
      ],
    },
    snapshots: {},
    activePid: 1,
    selectAccount: vi.fn(),
    historyView: false,
  } as unknown as AccountReadState;

  render(<SoulCalculatorPage account={account} goToReading={vi.fn()} />);

  selectChoiceOption('计算目标', '伤害期望');
  fireEvent.click(screen.getByLabelText('计入套装/首领对怪增伤'));
  commitNumberInput(screen.getByLabelText(/狂骨计算鬼火数/), '6');
  fireEvent.click(screen.getByRole('button', { name: '4+首领2' }));
  fireEvent.click(screen.getByLabelText('仅六星'));
  fireEvent.click(screen.getByLabelText('仅未装备'));
  fireEvent.click(screen.getByLabelText(/排除预设占用/));

  const advanced = screen.getByRole('region', { name: '属性区间与额外属性' });
  fireEvent.click(within(advanced).getByRole('button', { name: /额外属性/ }));
  commitNumberInput(within(advanced).getByLabelText('额外固定攻击'), '600');
  commitNumberInput(within(advanced).getByLabelText('额外暴伤%'), '120');

  fireEvent.click(screen.getByRole('button', { name: '开始计算' }));
  expect(capturedOptions).toHaveLength(1);
  const sent = capturedOptions[0];
  expect(sent.metric).toBe('damageExpectation');
  expect(sent.damageBonusMode).toBe('with-set-bonus');
  expect(sent.damageBonusOptions).toEqual({ kyokotsuOrbs: 6 });
  expect(sent.setGroups).toEqual([{ direction: '首领御魂', count: 2 }]);
  expect(sent.sixStarOnly).toBe(true);
  expect(sent.unequippedOnly).toBe(true);
  expect(sent.excludeInPlan).toBe(true);
  expect(sent.excludedUids).toHaveLength(6);
  expect(sent.extra.attack).toBe(600);
  expect(sent.extra.critDamage).toBeCloseTo(1.2, 6);

  expect(getChoiceTrigger('结果排序方式').textContent?.trim()).toBe('评分最高');
  expect(screen.queryByLabelText('与基线方案面板差值')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '返回修改条件' }));
  fireEvent.click(screen.getByRole('button', { name: '重置条件' }));
  expect(getChoiceTrigger('计算目标').textContent?.trim()).toBe('伤害输出');
  expect((screen.getByLabelText('仅未装备') as HTMLInputElement).checked).toBe(false);
});
