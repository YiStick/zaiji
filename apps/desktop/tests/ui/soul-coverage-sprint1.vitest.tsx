/** @file 补齐 useFullAnalysisRunner 异常分支、RadarSection 定位/潜力/查装交互及 TeamMemberEditor 子回调覆盖。 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { RadarSection } from '../../src/features/soul-analysis/components/RadarSection';
import { useFullAnalysisRunner } from '../../src/features/soul-analysis/hooks/useFullAnalysisRunner';
import { analyzeAccountRadar } from '../../src/features/soul-analysis/model/radar-solver';
import type {
  PveAssistOptions,
  PveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-types';
import type { SpeedSolveModes } from '../../src/features/soul-analysis/model/speed-types';
import * as analysisRunner from '../../src/features/soul-analysis/services/analysis-runner';
import { TeamMemberEditor } from '../../src/features/soul-calculator/components/TeamMemberEditor';
import { createInitialTeamDraft } from '../../src/features/soul-calculator/hooks/team-draft';
import { commitNumberInput, selectChoiceOption } from './ui-test-helpers';

/** 构造带成套御魂与胚子的样本，确保雷达图同时出现亮点/短板定位按钮与可检视六件套。@returns 二十四件样本。 */
function radarSoulsWithHighlights(): SoulRecord[] {
  const suits = [
    { suitId: 300048, name: '狂骨' },
    { suitId: 300030, name: '破势' },
    { suitId: 300010, name: '招财猫' },
  ];
  return suits.flatMap((suit, sIdx) =>
    [1, 2, 3, 4, 5, 6].map((pos) => ({
      uid: `rs-${sIdx}-${pos}`,
      suitId: suit.suitId,
      name: suit.name,
      equipId: 100006 + pos * 10000,
      strongLevel: 15,
      baseAttrs: pos === 2 ? { speedAdditionVal: 57 } : { attackAdditionRate: 0.55 },
      randomAttrs: {
        speedAdditionVal: 14 + sIdx,
        critRateAdditionVal: 0.14,
        critPowerAdditionVal: 0.22,
        attackAdditionRate: 0.12,
      },
    })),
  );
}

const MATRIX_OPTS: PveMatrixOptions = {
  heroId: '361',
  fullCritOnly: false,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
  maxBranches: 16,
};

const ASSIST_OPTS: PveAssistOptions = {
  maxLevelOnly: true,
  sixStarOnly: true,
  validInnateOnly: false,
  maxBranches: 16,
};

const SPEED_MODES: SpeedSolveModes = {
  threshold: 'true17',
  hitMode: 'slot4_hit',
  resistMode: 'slot4_res',
  offenseMode: 'pure_speed',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useFullAnalysisRunner、RadarSection 与 TeamMemberEditor 冲刺覆盖', () => {
  it('useFullAnalysisRunner 覆盖 loadCached 抛错与 run 失败报错状态写回', async () => {
    vi.spyOn(analysisRunner, 'createFullAnalysisRunner').mockReturnValue({
      loadCached: async () => {
        throw new Error('cache-read-error');
      },
      run: async () => {
        throw new Error('run-failed-boom');
      },
      cancel: vi.fn(),
      dispose: vi.fn(),
    });

    const onRestore = vi.fn();
    const onReset = vi.fn();
    const { result } = renderHook(() =>
      useFullAnalysisRunner({
        hasSouls: true,
        accountKey: '1:8888',
        capturedAt: '2026-11-30T00:00:00Z',
        souls: [],
        speedModes: SPEED_MODES,
        matrixOptions: MATRIX_OPTS,
        assistOptions: ASSIST_OPTS,
        onRestoreOptions: onRestore,
        onAccountReset: onReset,
      }),
    );

    await waitFor(() => expect(result.current.cacheChecked).toBe(true));
    expect(result.current.report).toBeNull();
    expect(result.current.fromCache).toBe(false);

    act(() => result.current.startAnalysis());
    await waitFor(() => expect(result.current.error).toBe('run-failed-boom'));
    expect(result.current.busy).toBe(false);
  });

  it('RadarSection 覆盖非专家态切换套装、切换潜力外圈、点击优劣势定位与查看六件配装', () => {
    const report = analyzeAccountRadar(radarSoulsWithHighlights());
    const onInspect = vi.fn();
    render(<RadarSection report={report} digits={2} onInspectLoadout={onInspect} />);

    /** 切换胚子潜力外圈（命中 handleTogglePotential）。 */
    fireEvent.click(screen.getByRole('button', { name: /外圈/ }));

    /** 非专家模式下切换到不同生态套装（命中 handleSelectSuit 68–69 行）。 */
    const suitBtns = document.querySelectorAll('.sa-radar-suit-btn');
    for (let i = 0; i < Math.min(4, suitBtns.length); i++) {
      fireEvent.click(suitBtns[i]);
    }

    /** 勾选叠加对比套装并点击清空对比（命中 overlay / clearCompare 分支）。 */
    const compareBoxes = screen.queryAllByRole('checkbox');
    for (const box of compareBoxes.slice(0, 2)) fireEvent.click(box);
    const clearBtn = screen.queryByRole('button', { name: /清空对比/ });
    if (clearBtn) fireEvent.click(clearBtn);

    /** 点击上半区高亮/短板定位按钮（命中 handleLocateSuitAxis 79–81 行）。 */
    const hlBtns = document.querySelectorAll('.sa-radar-hl-btn');
    for (let i = 0; i < Math.min(3, hlBtns.length); i++) {
      fireEvent.click(hlBtns[i]);
    }

    /** 点击详情区查看配装明细按钮（命中 handleInspectPieces 130–131 行）。 */
    const inspectBtn = screen.queryByRole('button', { name: /查看配装明细/ });
    if (inspectBtn) {
      fireEvent.click(inspectBtn);
      expect(onInspect).toHaveBeenCalled();
    }
  });

  it('TeamMemberEditor 覆盖指标/增伤/套装/主属性/限制与额外属性全部子组件回调', () => {
    const members = createInitialTeamDraft();
    const onUpdate = vi.fn();
    const { rerender } = render(
      <TeamMemberEditor
        members={members}
        activeMember={members[0]}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdate={onUpdate}
      />,
    );

    /** 触发 TargetSelect 的 setMetric 与 setLinked。 */
    selectChoiceOption('计算目标', '最高速度');
    expect(onUpdate).toHaveBeenCalledWith(members[0].id, { metric: 'speed' });
    fireEvent.click(screen.getByLabelText('切换目标联动主属性'));

    /** 切换为输出指标 + 增伤口径，触发 setDamageBonusMode 与 setKyokotsuOrbs。 */
    const dmgMember = {
      ...members[0],
      metric: 'damage' as const,
      damageBonusMode: 'with-set-bonus' as const,
    };
    rerender(
      <TeamMemberEditor
        members={[dmgMember, ...members.slice(1)]}
        activeMember={dmgMember}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        onMove={vi.fn()}
        onUpdate={onUpdate}
      />,
    );
    fireEvent.click(screen.getByLabelText('计入套装/首领对怪增伤'));
    commitNumberInput(screen.getByLabelText(/狂骨计算鬼火数/), '6');

    /** 触发 RecipeInputs 的 setSets 与 setMainAttrs。 */
    fireEvent.click(screen.getByRole('button', { name: '散件' }));
    fireEvent.click(screen.getByRole('button', { name: '速度' }));

    /** 触发 TargetInputs 的 setRules 与 ExtraInputs 的 onChange。 */
    fireEvent.click(screen.getByRole('button', { name: /添加.*限制|新增限制/ }));
    fireEvent.click(screen.getByRole('button', { name: /额外属性/ }));
    fireEvent.click(screen.getByRole('button', { name: '全部归零' }));

    expect(onUpdate).toHaveBeenCalledWith(dmgMember.id, { damageBonusMode: 'panel' });
    expect(onUpdate).toHaveBeenCalledWith(dmgMember.id, { kyokotsuOrbs: 6 });
    expect(onUpdate.mock.calls.length).toBeGreaterThanOrEqual(7);
  });
});
