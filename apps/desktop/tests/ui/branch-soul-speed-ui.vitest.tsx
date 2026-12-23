/** @file 补齐一速分组矩阵、通用六件配装抽屉与雷达顶点详情的边界分支覆盖。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoadoutDetailDrawer } from '../../src/features/soul-analysis/components/LoadoutDetailDrawer';
import { RadarAxisDetail } from '../../src/features/soul-analysis/components/RadarAxisDetail';
import { SpeedGroupMatrix } from '../../src/features/soul-analysis/components/SpeedGroupMatrix';
import type {
  RadarAxisResult,
  SuitRadarReport,
} from '../../src/features/soul-analysis/model/radar-types';
import type {
  SpeedGroupCategory,
  SpeedSetResult,
  SpeedSolveModes,
} from '../../src/features/soul-analysis/model/speed-types';

describe('SpeedGroupMatrix、LoadoutDetailDrawer 与 RadarAxisDetail 分支覆盖', () => {
  it('SpeedGroupMatrix 覆盖三类口径切换、未成套/默认副文案与套装搜索过滤', () => {
    const onModesChange = vi.fn();
    const mkItem = (patch: Partial<SpeedSetResult>): SpeedSetResult =>
      ({
        id: 'basic-300010',
        label: '招财猫',
        category: 'basic',
        suitId: '300010',
        resolvedSuitId: '300010',
        resolvedSuitName: '招财猫',
        status: 'ready',
        soulSpeed: 156,
        weakestSlot: null,
        extraStatLabel: null,
        extraStatValue: null,
        note: null,
        gapToNextInteger: 0.2,
        pieces: [],
        ...patch,
      }) as unknown as SpeedSetResult;

    const groups: Readonly<Record<SpeedGroupCategory, readonly SpeedSetResult[]>> = {
      basic: [
        mkItem({ id: 'basic-300010', label: '招财猫', category: 'basic', status: 'incomplete' }),
      ],
      hit: [mkItem({ id: 'hit-300010', label: '招财命中', category: 'hit' })],
      resist: [mkItem({ id: 'res-300010', label: '招财抵抗', category: 'resist' })],
      offense: [
        mkItem({ id: 'off-300048', label: '狂骨', category: 'offense', resolvedSuitName: '狂骨' }),
      ],
      other: [
        mkItem({
          id: 'other-best-set',
          label: '其他套装',
          category: 'other',
          resolvedSuitName: '火灵',
        }),
      ],
    };

    const modes: SpeedSolveModes = {
      threshold: 'true17',
      hitMode: 'hit_150',
      resistMode: 'res_150',
      offenseMode: 'full_crit',
    };
    const { rerender } = render(
      <SpeedGroupMatrix
        groups={groups}
        modes={modes}
        onModesChange={onModesChange}
        searchQuery="招财"
        onInspectItem={vi.fn()}
      />,
    );
    expect(screen.getByText('未成套或条件不足')).toBeTruthy();
    expect(screen.getAllByText('点击查看 6 件明细').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '4号位主命中' }));
    fireEvent.click(screen.getByRole('button', { name: '4号位主抵抗' }));
    expect(onModesChange).toHaveBeenCalledWith({ hitMode: 'slot4_hit' });
    expect(onModesChange).toHaveBeenCalledWith({ resistMode: 'slot4_res' });

    rerender(
      <SpeedGroupMatrix
        groups={groups}
        modes={modes}
        onModesChange={onModesChange}
        searchQuery=""
        onInspectItem={vi.fn()}
      />,
    );
    expect(screen.getByText('狂骨')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '纯套装极速' }));
    expect(onModesChange).toHaveBeenCalledWith({ offenseMode: 'pure_speed' });
  });

  it('LoadoutDetailDrawer 与 RadarAxisDetail 覆盖缺建议/说明文案与可强胚子定位分支', () => {
    render(
      <LoadoutDetailDrawer
        open
        title="测试配装"
        statusText="达标"
        metricSummary="速度 +155"
        note="附加口径说明"
        pieces={[]}
        advice={null}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('附加口径说明')).toBeTruthy();

    const suit = { suitId: '300048', suitName: '狂骨' } as unknown as SuitRadarReport;
    const onJump = vi.fn();
    const okAxis = {
      axisId: 'atk_cdmg',
      label: '攻暴输出',
      tier: 'graduate',
      status: 'ok',
      rawValue: 29000,
      score: 91.5,
      exceededTop: false,
      potentialDelta: 4.5,
      potentialScore: 96,
      unit: '',
      highScoreCount: 6,
      weakestSlot: 3,
      pieces: [],
      anchors: {
        starter: 20000,
        pass: 25000,
        graduate: 28000,
        top: 32000,
        unit: '',
        formulaNote: '攻×暴伤',
      },
      embryos: [
        {
          uid: 'emb-r1',
          suitId: '300048',
          suitName: '狂骨',
          position: 3,
          strongLevel: 6,
          mainAttrLabel: '防御',
          innateAttrLabel: null,
          keyAttrSummary: '暴伤+8%',
        },
      ],
    } as unknown as RadarAxisResult;
    const { rerender } = render(
      <RadarAxisDetail suit={suit} axis={okAxis} onJumpToSouls={onJump} />,
    );
    expect(screen.getByText(/胚子潜力 \+4\.5/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '定位' }));
    expect(onJump).toHaveBeenCalledWith(expect.objectContaining({ suitId: '300048', position: 3 }));

    rerender(
      <RadarAxisDetail
        suit={suit}
        axis={{
          ...okAxis,
          status: 'insufficient',
          statusReason: undefined,
          rawValue: null,
          score: null,
          embryos: [],
        }}
      />,
    );
    expect(screen.getByText(/当前条件不足/)).toBeTruthy();
  });
});
