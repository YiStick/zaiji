/** @file 覆盖共享弹框、确认弹框、复制按钮、分页、加成面板、精度设置与客户端设置边界分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DamageBonusFields, ExtraBonusPanel, RoleSwitcher } from '@zaiji/game-assets';
import { ConfirmDialog, CopyButton, CopyText, Dialog, ListPagination } from '@zaiji/ui';
import {
  flushClientSettings,
  persistClientSetting,
  removeClientSetting,
} from '../../src/shared/preferences/client-settings';
import {
  getNumberDigits,
  numberDigitsKey,
  setNumberDigits,
} from '../../src/shared/preferences/number-digits';
import { EMPTY_SOUL_PANEL_BONUS } from '../../src/shared/model/soul-metric-catalog';
import { commitNumberInput } from './ui-test-helpers';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('共享弹框、复制控件与偏好持久化边界分支', () => {
  it('Dialog 与 ConfirmDialog 覆盖遮罩点击、不可关闭锁拦截 Escape 及失败提示', async () => {
    const onClose = vi.fn();
    const { rerender, unmount } = render(
      <Dialog open title="测试弹框" onClose={onClose} closable={false}>
        <p>内容</p>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: '测试弹框' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    rerender(
      <Dialog open title="测试弹框" onClose={onClose} closable>
        <p>内容</p>
      </Dialog>,
    );
    const backdrop = document.querySelector('.z-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();

    /** ConfirmDialog 覆盖执行中锁定关闭与异常错误信息显示。 */
    let rejectTask!: (err: Error) => void;
    const onConfirmClose = vi.fn();
    render(
      <ConfirmDialog
        open
        title="确认删除"
        description="确认执行？"
        confirmLabel="确认删除"
        errorMessage="删除操作失败"
        onClose={onConfirmClose}
        onConfirm={() =>
          new Promise<boolean>((_, reject) => {
            rejectTask = reject;
          })
        }
      />,
    );
    expect(screen.getByRole('alertdialog', { name: '确认删除' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onConfirmClose).not.toHaveBeenCalled();
    await act(async () => {
      rejectTask(new Error('删除操作失败'));
    });
    expect(screen.getByRole('alert').textContent).toContain('删除操作失败');
  });

  it('CopyButton、CopyText、ListPagination、ExtraBonusPanel、DamageBonusFields 与 RoleSwitcher', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    });
    render(
      <>
        <CopyButton value="hello" label="复制文本" />
        <CopyButton value={null} label="空值复制" />
        <CopyText value="123" label="有数值" />
      </>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '复制文本' }));
      fireEvent.click(screen.getByRole('button', { name: '复制有数值' }));
    });
    expect(screen.getByText('复制失败，请手动复制')).toBeTruthy();
    expect((screen.getByRole('button', { name: '空值复制' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    const onPage = vi.fn();
    render(
      <ListPagination
        page={2}
        pageSize={12}
        total={30}
        onPageChange={onPage}
        pageSizeOptions={[8, 9, 12]}
        onPageSizeChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '上一页' }));
    expect(onPage).toHaveBeenCalledWith(1);

    const onBonus = vi.fn();
    render(
      <>
        <ExtraBonusPanel
          defaultOpen
          value={{ ...EMPTY_SOUL_PANEL_BONUS, attackRate: 0.1, crit: -0.05, speed: 5 }}
          onChange={onBonus}
        />
        <DamageBonusFields
          mode="with-set-bonus"
          onModeChange={vi.fn()}
          kyokotsuOrbs={8}
          onKyokotsuOrbsChange={vi.fn()}
        />
        <RoleSwitcher
          value={null}
          onChange={vi.fn()}
          onRead={vi.fn()}
          options={[{ value: '1:1', label: '晴明' }]}
          primaryControl={{
            isPrimary: false,
            disabled: true,
            onToggle: vi.fn(),
          }}
        />
      </>,
    );
    const firstInput = screen.getByLabelText('额外攻击%');
    commitNumberInput(firstInput, '');
    expect(onBonus).toHaveBeenCalled();
  });

  it('number-digits 与 client-settings 覆盖非法值忽略、storage 事件同步与无 Tauri 安全返回', async () => {
    setNumberDigits(99 as never);
    expect(getNumberDigits()).toBe(4);
    window.dispatchEvent(new StorageEvent('storage', { key: 'other-key', newValue: '3' }));
    window.dispatchEvent(new StorageEvent('storage', { key: numberDigitsKey, newValue: 'bad' }));
    expect(getNumberDigits()).toBe(4);

    await flushClientSettings();
    await persistClientSetting('pinganchong-layout-monitor', 'mon-1');
    removeClientSetting('pinganchong-layout-monitor');
    expect(localStorage.getItem('pinganchong-layout-monitor')).toBeNull();
  });
});
