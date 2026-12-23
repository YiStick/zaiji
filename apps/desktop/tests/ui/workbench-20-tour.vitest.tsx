/** @file 验证 2.0 工作台的庭院绘卷氛围容器与 3 步漫游引导。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkbenchPage } from '../../src/features/workbench/WorkbenchPage';

describe('W2.4 工作台 2.0 绘卷氛围与漫游引导', () => {
  it('渲染庭院绘卷背景并支持开启与关闭 3 步工作台导览', async () => {
    const { container } = render(<WorkbenchPage snapshot={null} onReading={vi.fn()} />);
    expect(container.querySelector('.z-banner-backdrop')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '✦ 工作台导览' }));
    expect(await screen.findByRole('dialog', { name: '多开方案下拉快启' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(await screen.findByRole('dialog', { name: '日常周常与活动截止速览' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    expect(screen.queryByRole('dialog', { name: '日常周常与活动截止速览' })).toBeNull();
  });
});
