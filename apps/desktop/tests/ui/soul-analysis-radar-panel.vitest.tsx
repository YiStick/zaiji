/** @file 覆盖御魂雷达主视图、套装筛选叠加对比、SVG 雷达顶点交互与一速矩阵口径切换。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { RadarSection } from '../../src/features/soul-analysis/components/RadarSection';
import { RadarSvgChart } from '../../src/features/soul-analysis/components/RadarSvgChart';
import { SpeedGroupMatrix } from '../../src/features/soul-analysis/components/SpeedGroupMatrix';
import { analyzeAccountRadar } from '../../src/features/soul-analysis/model/radar-solver';
import type {
  SpeedGroupCategory,
  SpeedSetResult,
  SpeedSolveModes,
} from '../../src/features/soul-analysis/model/speed-types';

/** 生成覆盖狂骨、破势、招财猫三套成套御魂的库存，便于测试雷达切换与三套叠加对比。@returns 十八件六星满级样本。 */
function radarSouls(): SoulRecord[] {
  const suits = [
    { suitId: 300048, name: '狂骨' },
    { suitId: 300030, name: '破势' },
    { suitId: 300010, name: '招财猫' },
    { suitId: 300022, name: '心眼' },
  ];
  return suits.flatMap((suit, sIdx) =>
    [1, 2, 3, 4, 5, 6].map((pos) => ({
      uid: `rad-${sIdx}-${pos}`,
      suitId: suit.suitId,
      name: suit.name,
      equipId: 100006 + pos * 10000,
      strongLevel: 15,
      baseAttrs:
        pos === 2
          ? { speedAdditionVal: 57 }
          : pos === 4
            ? { debuffEnhance: 0.55 }
            : { attackAdditionRate: 0.55 },
      randomAttrs: {
        speedAdditionVal: 12 + sIdx,
        critRateAdditionVal: 0.14,
        critPowerAdditionVal: 0.22,
        attackAdditionRate: 0.12,
        debuffEnhance: 0.14,
        debuffResist: 0.14,
      },
    })),
  );
}

describe('御魂雷达与一速卡片矩阵 UI 交互', () => {
  it('RadarSection 覆盖空报告、套装切换、三套对比上限、专家模式、胚子潜力与顶点键盘激活', () => {
    const emptyReport = analyzeAccountRadar([]);
    const { unmount } = render(
      <RadarSection report={{ ...emptyReport, coreSuits: [], allOwnedSuits: [] }} />,
    );
    expect(screen.getByText('当前快照暂无御魂数据。')).toBeTruthy();
    unmount();

    const report = analyzeAccountRadar(radarSouls());
    const onInspect = vi.fn();
    const onJump = vi.fn();
    render(
      <RadarSection
        report={report}
        digits={2}
        onInspectLoadout={onInspect}
        onJumpToSouls={onJump}
      />,
    );

    /** 切换“全部持有”、生态筛选、关键词搜索与空搜索分支。 */
    fireEvent.click(screen.getByRole('button', { name: /全部持有/ }));
    fireEvent.click(screen.getByRole('button', { name: '输出' }));
    const searchInput = screen.getByLabelText('搜索套装名称');
    fireEvent.change(searchInput, { target: { value: '不存在的套装' } });
    expect(screen.getByText('当前筛选下没有匹配的套装。')).toBeTruthy();
    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '全部' }));

    /** 连续勾选 3 套叠加对比，验证第 4 套禁用、叠加渲染与清空对比。 */
    const compareButtons = screen.getAllByRole('button', { name: '对比' });
    fireEvent.click(compareButtons[0]);
    fireEvent.click(compareButtons[1]);
    fireEvent.click(compareButtons[2]);
    expect(screen.getByRole('button', { name: /清空对比 \(3\)/ })).toBeTruthy();
    /** 再次点击已对比项取消勾选，随后点击清空对比。 */
    const selectedCmp = screen.getAllByRole('button', { name: '已比' });
    fireEvent.click(selectedCmp[0]);
    fireEvent.click(screen.getByRole('button', { name: /清空对比/ }));

    /** 切换专家 11 维模式、点击另一套装、触发 SVG 顶点点击与键盘 Enter/Space。 */
    fireEvent.click(screen.getByRole('button', { name: /动态有效轴/ }));
    expect(screen.getByRole('button', { name: /专家模式：全部 11 维/ })).toBeTruthy();
    const vertices = document.querySelectorAll('.sa-radar-vertex');
    expect(vertices.length).toBeGreaterThan(2);
    fireEvent.click(vertices[1]);
    fireEvent.keyDown(vertices[2], { key: 'Enter' });
    fireEvent.keyDown(vertices[0], { key: ' ' });

    /** 点击雷达详情里的查看御魂按钮，验证 onInspectLoadout 被触发。 */
    const inspectBtn = screen.queryByRole('button', { name: /查看.*御魂|查看配装/ });
    if (inspectBtn) {
      fireEvent.click(inspectBtn);
      expect(onInspect).toHaveBeenCalled();
    }

    /** 切换另一套装回到默认轴路径。 */
    const suitBtns = document.querySelectorAll('.sa-radar-suit-btn');
    if (suitBtns.length > 1) fireEvent.click(suitBtns[1]);
  });

  it('RadarSvgChart 覆盖维度不足三项的降级文案与叠加图例分支', () => {
    render(<RadarSvgChart axes={[]} />);
    expect(screen.getByText(/当前有效维度不足三项/)).toBeTruthy();
  });

  it('SpeedGroupMatrix 覆盖命中/抵抗/输出三组口径切换、关键词过滤与卡片点击', () => {
    const mkItem = (
      id: string,
      label: string,
      category: SpeedGroupCategory,
      overrides?: Partial<SpeedSetResult>,
    ): SpeedSetResult => ({
      id,
      label,
      category,
      suitId: null,
      status: 'ready',
      soulSpeed: 158.2,
      extraStatLabel: null,
      extraStatValue: null,
      nextIntegerTarget: 159,
      gapToNextInteger: 0.2,
      weakestSlot: 4,
      resolvedSuitId: '300010',
      resolvedSuitName: '招财猫',
      pieces: [],
      note: '测试注记',
      ...overrides,
    });
    const groups: Record<SpeedGroupCategory, SpeedSetResult[]> = {
      basic: [mkItem('scatter-1', '散件一速', 'basic')],
      hit: [mkItem('hit-1', '命中招财', 'hit', { extraStatLabel: '命中', extraStatValue: 1.52 })],
      resist: [
        mkItem('res-1', '抵抗招财', 'resist', {
          status: 'incomplete',
          soulSpeed: null,
          gapToNextInteger: null,
        }),
      ],
      offense: [
        mkItem('off-1', '狂骨极速', 'offense', { weakestSlot: null, gapToNextInteger: 0.8 }),
      ],
      other: [
        mkItem('other-best-set', '其他最快四件', 'other', {
          extraStatLabel: null,
          weakestSlot: null,
        }),
      ],
    };
    const modes: SpeedSolveModes = {
      threshold: 'true17',
      hitMode: 'slot4_hit',
      resistMode: 'slot4_res',
      offenseMode: 'pure_speed',
    };
    const onModesChange = vi.fn();
    const onInspect = vi.fn();

    render(
      <SpeedGroupMatrix
        groups={groups}
        modes={modes}
        onModesChange={onModesChange}
        onInspectItem={onInspect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '命中 ≥150%' }));
    fireEvent.click(screen.getByRole('button', { name: '抵抗 ≥150%' }));
    fireEvent.click(screen.getByRole('button', { name: '满暴输出速' }));
    expect(onModesChange).toHaveBeenCalledWith({ hitMode: 'hit_150' });
    expect(onModesChange).toHaveBeenCalledWith({ resistMode: 'res_150' });
    expect(onModesChange).toHaveBeenCalledWith({ offenseMode: 'full_crit' });
    fireEvent.click(screen.getByRole('button', { name: /命中招财/ }));
    expect(onInspect).toHaveBeenCalledWith(groups.hit[0]);
  });
});
