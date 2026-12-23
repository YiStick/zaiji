/** @file 验证按需页面出错时保留可见提示。 */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LoadBoundary } from '../../src/shared/components/LoadBoundary';

/** 模拟页面加载失败，以验证错误边界。 @returns 此组件始终抛出错误。 */
function BrokenPage(): never {
  throw new Error('加载失败');
}

it('页面加载失败时显示恢复提示', () => {
  /** 静默预期的 React 错误日志。 */
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(
      <LoadBoundary>
        <BrokenPage />
      </LoadBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('页面加载失败');
  } finally {
    log.mockRestore();
  }
});
