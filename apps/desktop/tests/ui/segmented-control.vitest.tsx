/** @file 验证公共分段单选组件的点击、禁用项跳过及键盘方向键导航。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from '@zaiji/ui';

describe('SegmentedControl', () => {
  it('渲染图标与副注，并支持点击与键盘方向键/首末键切换', () => {
    /** handleChange 收集用户的选中值变更，用于断言受控回调。 */
    const handleChange = vi.fn();
    render(
      <SegmentedControl
        value="quantity"
        ariaLabel="合成策略"
        onChange={handleChange}
        options={[
          { value: 'quantity', label: '多数量', hint: '4–6 星' },
          { value: 'disabled-mode', label: '禁用项', disabled: true },
          { value: 'six-star', label: '多 6 星', icon: <span data-testid="star-icon">★</span> },
        ]}
      />,
    );

    const group = screen.getByRole('radiogroup', { name: '合成策略' });
    expect(group).toBeTruthy();
    const first = screen.getByRole('radio', { name: /多数量/ });
    const third = screen.getByRole('radio', { name: /多 6 星/ });
    expect(first.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('star-icon')).toBeTruthy();

    /** 右键应跳过禁用项直接选中「多 6 星」并转移焦点。 */
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(handleChange).toHaveBeenCalledWith('six-star');
    expect(document.activeElement).toBe(third);

    /** Home 键回到首个可用项。 */
    fireEvent.keyDown(third, { key: 'Home' });
    expect(document.activeElement).toBe(first);

    /** 点击不同选项时触发回调。 */
    fireEvent.click(third);
    expect(handleChange).toHaveBeenLastCalledWith('six-star');
  });
});
