/** @file 验证账号选择菜单的键盘和外部点击行为。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ChoiceMenu } from '@zaiji/ui';
import { getChoiceTrigger } from './ui-test-helpers';

it('使用方向键选择，Escape 和外部点击关闭菜单', () => {
  /** 两个选项和回调用于检验切换，不读取真实账号。 */
  const onChange = vi.fn();
  render(
    <div className="app-shell">
      <ChoiceMenu
        ariaLabel="切换角色"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: '角色甲' },
          { value: 'b', label: '角色乙' },
        ]}
      />
      <button type="button">外部</button>
    </div>,
  );
  const trigger = getChoiceTrigger('切换角色');
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  fireEvent.keyDown(trigger, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledWith('b');
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.click(trigger);
  fireEvent.keyDown(trigger, { key: 'Escape' });
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.click(trigger);
  fireEvent.mouseDown(screen.getByRole('button', { name: '外部' }));
  expect(screen.queryByRole('listbox')).toBeNull();
});
