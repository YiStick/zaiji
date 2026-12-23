/** @file 验证公共进度条组件 ProgressBarBlock 的确定进度、不定进度、辅助说明与样式变体。 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBarBlock } from '@zaiji/ui';

describe('ProgressBarBlock', () => {
  it('确定进度下渲染 @zaiji/ui ProgressBar、截断越界百分比与辅助说明', () => {
    const { rerender } = render(
      <ProgressBarBlock
        label="当前阶段：正在分析"
        progressLabel="分析进度"
        value={45}
        detail="正在计算一速组合"
      >
        <span>扩展提示</span>
      </ProgressBarBlock>,
    );
    const bar = screen.getByRole('progressbar', { name: '分析进度' });
    expect(bar.getAttribute('aria-valuenow')).toBe('45');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(screen.getByText('45%')).toBeTruthy();
    expect(screen.getByText('正在计算一速组合')).toBeTruthy();
    expect(screen.getByText('扩展提示')).toBeTruthy();

    rerender(
      <ProgressBarBlock
        label="分数进度"
        progressLabel="分数进度条"
        value={1}
        max={4}
        variant="plain"
      />,
    );
    expect(screen.getByText('25%')).toBeTruthy();
    expect(
      screen.getByRole('progressbar', { name: '分数进度条' }).getAttribute('aria-valuemax'),
    ).toBe('4');

    rerender(<ProgressBarBlock label="超界值" progressLabel="超界进度" value={150} max={100} />);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(
      screen.getByRole('progressbar', { name: '超界进度' }).getAttribute('aria-valuenow'),
    ).toBe('100');
  });

  it('省略 value 或非法 max 时渲染不定进度，支持自定义状态与不定文案', () => {
    const { rerender } = render(
      <ProgressBarBlock label="正在检测" progressLabel="检测进度" indeterminateText="处理中" />,
    );
    const bar = screen.getByRole('progressbar', { name: '检测进度' });
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.hasAttribute('aria-valuemax')).toBe(false);
    expect(screen.getByText('处理中')).toBeTruthy();

    rerender(
      <ProgressBarBlock
        label="自定义状态"
        progressLabel="自定义进度"
        value={3}
        max={0}
        statusText="待定"
      />,
    );
    expect(
      screen.getByRole('progressbar', { name: '自定义进度' }).hasAttribute('aria-valuenow'),
    ).toBe(false);
    expect(screen.getByText('待定')).toBeTruthy();
  });
});
