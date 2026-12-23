/** @file 覆盖御魂弃置 UI 格式化、核心判定参数面板、条件芯片矩阵与报告交互 Hook 全分支。 */
import { fireEvent, render, renderHook, screen, act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  formatSlotMainSummary,
  matchesRuleSearch,
  summarizePresetPolicy,
} from '../../src/features/soul-discard/components/rule-ui-format';
import { RuleGroupConditions } from '../../src/features/soul-discard/components/RuleGroupConditions';
import { RulePolicyPanel } from '../../src/features/soul-discard/components/RulePolicyPanel';
import { useDiscardReportState } from '../../src/features/soul-discard/hooks/useDiscardReportState';
import { SOUL_ARCHETYPE_MAP } from '../../src/features/soul-discard/model/soul-archetypes';
import { defaultRulePresetsStore } from '../../src/features/soul-discard/model/rule-preset-builtins';
import type { RuleEvaluationRow } from '../../src/features/soul-discard/model/rule-preset-engine';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

describe('soul-discard UI 格式化、参数面板、条件矩阵与报告 Hook 边界', () => {
  it('rule-ui-format 覆盖未知主属性回退、三种腿数摘要与联合搜索全命中分支', () => {
    expect(formatSlotMainSummary([])).toBe('全号位任意主属性');
    expect(
      formatSlotMainSummary([
        { slot: 1, main: 'attackAdditionVal' },
        { slot: 2, main: 'customUnknownMain' },
      ]),
    ).toContain('2customUnknownMain');

    const store = defaultRulePresetsStore();
    const preset = store.presets[0];
    expect(summarizePresetPolicy(preset)).toContain('同款');
    expect(
      summarizePresetPolicy({
        ...preset,
        upgradePolicy: { ...preset.upgradePolicy, allow2Legs: 'full-only', allow3Legs: 'normal' },
      }),
    ).toContain('兼顾3腿');

    const firstArch = Object.keys(SOUL_ARCHETYPE_MAP)[0] as keyof typeof SOUL_ARCHETYPE_MAP;
    const group = {
      ...preset.groups[0],
      name: '暴击输出',
      description: '适合破势',
      setNames: ['破势'],
      archetype: firstArch,
      heroes: ['阿修罗'],
    };
    expect(matchesRuleSearch(group, '')).toBe(true);
    expect(matchesRuleSearch(group, '暴击输出')).toBe(true);
    expect(matchesRuleSearch(group, '适合破势')).toBe(true);
    expect(matchesRuleSearch(group, '破势')).toBe(true);
    expect(matchesRuleSearch(group, firstArch.toLowerCase())).toBe(true);
    expect(matchesRuleSearch(group, '阿修罗')).toBe(true);
    expect(matchesRuleSearch(group, '完全不存在')).toBe(false);
  });

  it('RulePolicyPanel 与 RuleGroupConditions 覆盖腿数档位切换、三项数字边界与芯片切换', () => {
    const basePreset = {
      ...defaultRulePresetsStore().presets[0],
      builtin: false,
      upgradePolicy: {
        ...defaultRulePresetsStore().presets[0].upgradePolicy,
        allow2Legs: 'full-only' as const,
        allow3Legs: 'normal' as const,
      },
    };
    const onPresetChange = vi.fn();
    render(<RulePolicyPanel draft={basePreset} disabled={false} onChange={onPresetChange} />);

    /** 切换腿数门槛至 balanced-3full / strict-4 / relaxed-3，并触发强弃线、优秀线、极速输入回调。 */
    selectChoiceOption('初始腿数门槛', '满4腿 + 3腿全中');
    selectChoiceOption('初始腿数门槛', '仅满4腿（非瘸腿）');
    selectChoiceOption('初始腿数门槛', '兼顾3腿（2腿全中留）');
    commitNumberInput(screen.getByLabelText('强弃线强化命中次数'), '2');
    commitNumberInput(screen.getByLabelText('强弃线强化命中次数'), 'abc');
    commitNumberInput(screen.getByLabelText('优秀线强化命中次数'), '5');
    commitNumberInput(screen.getByLabelText('极速独立保护阈值'), '0');
    commitNumberInput(screen.getByLabelText('极速独立保护阈值'), '16.5');
    expect(onPresetChange).toHaveBeenCalled();

    /** RuleGroupConditions 覆盖号位×主属性添加与取消、固有属性与核心副属性切换。 */
    const group = {
      ...basePreset.groups[0],
      slotMainPairs: [{ slot: 1, main: 'attackAdditionVal' }],
      innateStats: ['attackAdditionRate'],
      coreSubstats: ['speedAdditionVal'],
    };
    const onGroupChange = vi.fn();
    render(<RuleGroupConditions group={group} disabled={false} onChange={onGroupChange} />);
    const fixedAtkBtn = screen.getByRole('button', { name: '固定攻击' });
    fireEvent.click(fixedAtkBtn);
    const critBtns = screen.getAllByRole('button', { name: '暴击' });
    fireEvent.click(critBtns[0]);
    const innateGroup = screen.getByRole('group', { name: '首领固有属性' });
    fireEvent.click(innateGroup.querySelectorAll('button')[0]);
    const coreGroup = screen.getByRole('group', { name: /核心有效副属性/ });
    const coreButtons = coreGroup.querySelectorAll('button');
    fireEvent.click(coreButtons[0]);
    fireEvent.click(coreButtons[1]);
    expect(onGroupChange).toHaveBeenCalled();
  });

  it('useDiscardReportState 覆盖已保留不可勾选、取消勾选、取消手动保留、页容量切换与关弹窗', () => {
    const rows = [
      { uid: 'u1', status: 'candidate', discardCategory: 'strong', suitName: '破势', position: 1 },
      {
        uid: 'u2',
        status: 'candidate',
        discardCategory: 'moderate',
        suitName: '破势',
        position: 2,
      },
      {
        uid: 'u3',
        status: 'candidate',
        discardCategory: 'redundancy',
        suitName: '破势',
        position: 3,
      },
    ] as unknown as RuleEvaluationRow[];
    const onStateChange = vi.fn();
    const { result } = renderHook(() =>
      useDiscardReportState({
        rows,
        initialSelectedIds: ['u1'],
        initialManualKeptIds: ['u2'],
        onStateChange,
      }),
    );
    act(() => {
      result.current.toggleSelect('u2');
      result.current.toggleSelect('u1');
      result.current.toggleKeep('u2');
      result.current.handleCardSize(12);
      result.current.openDialog();
      result.current.closeDialog();
    });
    expect(result.current.session.selected).toEqual([]);
    expect(result.current.session.kept).toEqual([]);
    expect(result.current.size).toBe(12);
    expect(result.current.dialog).toBe(false);
    expect(onStateChange).toHaveBeenCalled();
  });
});
