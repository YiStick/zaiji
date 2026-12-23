/** @file 覆盖御魂分析 PVE 工具条、辅助方案行、速度输出条、分享弹框与进度弹框未覆盖分支及回调。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AnalysisProgressModal } from '../../src/features/soul-analysis/components/AnalysisProgressModal';
import { PveAssistPlanItem } from '../../src/features/soul-analysis/components/PveAssistPlanItem';
import { PveMatrixToolbar } from '../../src/features/soul-analysis/components/PveMatrixToolbar';
import { PveSpeedDpsStrip } from '../../src/features/soul-analysis/components/PveSpeedDpsStrip';
import { ShareSummaryModal } from '../../src/features/soul-analysis/components/ShareSummaryModal';
import { pveBenchmarkHeroes } from '../../src/features/soul-analysis/model/pve-output-presets';
import type {
  PveAssistPlanResult,
  PveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-types';
import type { PveSpeedDpsResult } from '../../src/features/soul-analysis/model/pve-speed-dps';
import type { AccountRadarReport } from '../../src/features/soul-analysis/model/radar-types';
import type { SpeedAnalysisReport } from '../../src/features/soul-analysis/model/speed-types';
import type { SoulRecord } from '../../src/shared/types/account-types';

const samplePanel = {
  attack: 9000,
  hp: 15000,
  defense: 600,
  speed: 186,
  crit: 1,
  critDamage: 2.8,
  effectHit: 0,
  effectResist: 0,
};

const fakePiece = { uid: 'p1', equipId: 110006, suitId: 300030 } as SoulRecord;

describe('soul-analysis PVE 工具条、辅助行、速度输出条、分享与进度弹框分支', () => {
  it('PveMatrixToolbar 覆盖标杆切换与快捷配速档位（不限速 / 指定速度）点击回调', () => {
    const heroWithSpeeds =
      pveBenchmarkHeroes.find((h) => h.speedPresets.length > 1) ?? pveBenchmarkHeroes[0];
    const onChange = vi.fn();
    const options: PveMatrixOptions = {
      heroId: heroWithSpeeds.id,
      fullCritOnly: true,
      superStar: false,
      minSpeed: heroWithSpeeds.speedPresets[0] ?? null,
      validInnateOnly: false,
      maxLevelOnly: true,
      sixStarOnly: true,
      includeExtendedColumns: false,
      qualifiedLine: null,
      graduatedLine: null,
    };
    render(<PveMatrixToolbar options={options} onChange={onChange} />);
    const noLimitBtn = screen.queryByRole('button', { name: '不限速' });
    if (noLimitBtn) fireEvent.click(noLimitBtn);
    const spdBtn = screen.queryByRole('button', { name: `≥${heroWithSpeeds.speedPresets[0]}速` });
    if (spdBtn) fireEvent.click(spdBtn);
    /** 点击另一标杆触发 selectHero。 */
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(onChange).toHaveBeenCalled();
  });

  it('PveAssistPlanItem 与 PveSpeedDpsStrip 覆盖查看御魂与去提升全部抽屉回调', () => {
    const onInspect = vi.fn();
    const assistPlan: PveAssistPlanResult = {
      planId: 'custom-four-two',
      label: '招财配速',
      note: '说明',
      recipe: { kind: 'fourPlusTwo', fourSuitId: '300010', twoSuitId: null },
      result: {
        metric: 'speed',
        panelMode: 'total',
        value: 260,
        qualifiedLine: 250,
        graduatedLine: 270,
        tier: 'qualified',
        pieces: [fakePiece],
        totalPanel: samplePanel,
        bonusPanel: samplePanel,
        visited: 10,
        truncated: false,
        elapsedMs: 1,
        missingInnateCount: 0,
      },
    };
    render(
      <PveAssistPlanItem heroName="千姬" plan={assistPlan} digits={2} onInspect={onInspect} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '查看御魂' }));
    fireEvent.click(screen.getByRole('button', { name: '去提升' }));
    expect(onInspect).toHaveBeenCalledTimes(2);
    expect(onInspect.mock.calls[0][0].focusSuitId).toBe('300010');

    const speedDpsData: PveSpeedDpsResult = {
      heroId: 'unknown-hero',
      heroName: '雪御前',
      basePanel: samplePanel,
      totalElapsedMs: 1,
      items: [
        {
          preset: {
            id: 'zhenge-185',
            label: '针歌>185',
            fourSuitId: '300036',
            twoSuitId: '300077',
            minSpeedExclusive: 185,
            qualifiedLine: 22000,
            graduatedLine: 25000,
            note: '高速针歌',
          },
          result: {
            metric: 'attackCritDamage',
            panelMode: 'total',
            value: 25200,
            qualifiedLine: 22000,
            graduatedLine: 25000,
            tier: 'graduated',
            pieces: [fakePiece],
            totalPanel: samplePanel,
            bonusPanel: samplePanel,
            visited: 10,
            truncated: false,
            elapsedMs: 1,
            missingInnateCount: 0,
          },
        },
      ],
    };
    render(<PveSpeedDpsStrip data={speedDpsData} onInspect={onInspect} />);
    const viewBtns = screen.getAllByRole('button', { name: '查看御魂' });
    const upgBtns = screen.getAllByRole('button', { name: '去提升' });
    fireEvent.click(viewBtns[viewBtns.length - 1]);
    fireEvent.click(upgBtns[upgBtns.length - 1]);
    expect(onInspect).toHaveBeenCalledTimes(4);
  });

  it('ShareSummaryModal 与 AnalysisProgressModal 覆盖关闭态、空 PVE/空优短板回退与空进度态', () => {
    const emptySpeed = {
      allItems: [],
      diagnostics: { sixStarMaxCount: 0, embryoCount: 0 },
      overview: {
        fullSpeedCount: 0,
        true17Count: 0,
        fake17Count: 0,
        true16Count: 0,
        headTailByThreshold: { true17: { heads: [], hitTails: [], resistTails: [] } },
      },
    } as unknown as SpeedAnalysisReport;
    const emptyRadar = {
      profileTags: [],
      strengths: [],
      weaknesses: [],
      globalAxes: [],
      suitEcosystems: [],
    } as unknown as AccountRadarReport;

    const { rerender } = render(
      <ShareSummaryModal
        open={false}
        onClose={vi.fn()}
        accountName="   "
        speedReport={emptySpeed}
        pveResult={null}
        radarReport={emptyRadar}
      />,
    );
    expect(screen.queryByText(/分享摘要预览/)).toBeNull();

    rerender(
      <ShareSummaryModal
        open
        onClose={vi.fn()}
        accountName=""
        speedReport={emptySpeed}
        pveResult={null}
        radarReport={emptyRadar}
      />,
    );
    expect(screen.getByText(/分享摘要预览 · 当前角色/)).toBeTruthy();
    expect(screen.getAllByText(/尚未运行 PVE 批量计算/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/优势 Top3：暂无/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/短板 Top3：暂无/).length).toBeGreaterThan(0);

    render(<AnalysisProgressModal open progress={null} onCancel={vi.fn()} />);
    expect(screen.getByText(/准备御魂索引/)).toBeTruthy();
    expect(screen.getByText('正在启动后台分析线程…')).toBeTruthy();
  });
});
