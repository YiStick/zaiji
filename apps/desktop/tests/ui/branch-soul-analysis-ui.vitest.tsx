/** @file 补齐 PVE 主容器、输出矩阵与矩阵工具栏的条件渲染和交互分支覆盖。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PveMatrixToolbar } from '../../src/features/soul-analysis/components/PveMatrixToolbar';
import { PveOutputMatrix } from '../../src/features/soul-analysis/components/PveOutputMatrix';
import { PveSection } from '../../src/features/soul-analysis/components/PveSection';
import { pveBenchmarkHeroes } from '../../src/features/soul-analysis/model/pve-output-presets';
import type {
  PveBatchProgress,
  PveBatchResult,
  PveMatrixOptions,
  PveMatrixResult,
} from '../../src/features/soul-analysis/model/pve-types';
import { blankPanel } from '../../src/features/soul-calculator/model/config';

const BASE_MATRIX_OPTS: PveMatrixOptions = {
  heroId: pveBenchmarkHeroes[0].id,
  fullCritOnly: true,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
};

describe('PVE 主容器、输出矩阵与矩阵工具栏分支覆盖', () => {
  it('覆盖计算进度/报错/缓存/缺固有警告/不可暴/截断与快捷配速档位分支', () => {
    const onRecompute = vi.fn();
    const onCancel = vi.fn();
    const onInspect = vi.fn();
    const onMatrixChange = vi.fn();

    const progress = {
      completed: 3,
      total: 10,
      label: '矩阵计算中',
    } as unknown as PveBatchProgress;

    const { rerender, unmount: unmountSec } = render(
      <PveSection
        matrixOptions={BASE_MATRIX_OPTS}
        onMatrixOptionsChange={onMatrixChange}
        batchResult={null}
        busy
        progress={progress}
        fromCache={false}
        error="求解异常测试"
        onRecompute={onRecompute}
        onCancel={onCancel}
        onInspect={onInspect}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('求解异常测试');
    fireEvent.click(screen.getByRole('button', { name: /取消|停止/ }));
    expect(onCancel).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: /常规辅助/ }));
    fireEvent.click(screen.getByRole('tab', { name: /PVE 输出/ }));

    const matrix = {
      heroId: '392',
      heroName: '季',
      metric: 'attackCritDamage',
      canCrit: false,
      panelMode: 'total',
      missingInnateCount: 4,
      columns: [{ id: 'c1', name: '歌伎', suitId: '300077' }],
      rows: [
        {
          suitId: '300048',
          suitName: '狂骨',
          cells: [
            {
              suitId: '300048',
              suitName: '狂骨',
              columnId: 'c1',
              columnName: '歌伎',
              result: {
                metric: 'attackCritDamage',
                panelMode: 'total',
                value: 31200,
                tier: 'graduated',
                qualifiedLine: 25000,
                graduatedLine: 30000,
                truncated: true,
                missingInnateCount: 0,
                pieces: [],
                totalPanel: { ...blankPanel, attack: 9500, critDamage: 3.1 },
                bonusPanel: blankPanel,
                elapsedMs: 1,
                visited: 10,
              },
            },
          ],
        },
      ],
      elapsedMs: 5,
    } as unknown as PveMatrixResult;

    rerender(
      <PveSection
        matrixOptions={BASE_MATRIX_OPTS}
        onMatrixOptionsChange={onMatrixChange}
        batchResult={
          {
            version: 1,
            computedAt: 1,
            totalElapsedMs: 5,
            matrix,
            assists: [],
          } as unknown as PveBatchResult
        }
        busy={false}
        progress={null}
        fromCache
        error=""
        onRecompute={onRecompute}
        onCancel={onCancel}
        onInspect={onInspect}
      />,
    );
    expect(screen.getByText('已自动保留')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '重新计算' }));
    expect(onRecompute).toHaveBeenCalledWith(true);
    unmountSec();

    render(
      <PveOutputMatrix
        matrix={matrix}
        fullCritOnly={false}
        hasSpeedConstraint
        onInspect={onInspect}
      />,
    );
    expect(screen.getAllByText(/≥/).length).toBeGreaterThan(0);
    for (const btn of screen.queryAllByRole('button')) fireEvent.click(btn);
    expect(onInspect).toHaveBeenCalled();

    const nonCritHero = pveBenchmarkHeroes.find((h) => !h.canCrit) ?? pveBenchmarkHeroes[0];
    const critDmgHero = pveBenchmarkHeroes.find((h) => h.metric === 'critDamage') ?? nonCritHero;
    const { rerender: rerenderTb } = render(
      <PveMatrixToolbar
        options={{ ...BASE_MATRIX_OPTS, heroId: nonCritHero.id }}
        onChange={onMatrixChange}
      />,
    );
    expect(screen.getByText('不可暴特例（已关闭满暴）')).toBeTruthy();
    rerenderTb(
      <PveMatrixToolbar
        options={{ ...BASE_MATRIX_OPTS, heroId: critDmgHero.id, minSpeed: 128 }}
        onChange={onMatrixChange}
      />,
    );
    for (const btn of screen
      .queryAllByRole('button', { name: /不限|128|135|140|150/ })
      .slice(0, 3)) {
      fireEvent.click(btn);
    }
    const numInputs = document.querySelectorAll('input[type="number"]');
    if (numInputs[0]) fireEvent.change(numInputs[0], { target: { value: '280' } });
    expect(onMatrixChange).toHaveBeenCalled();
  });
});
