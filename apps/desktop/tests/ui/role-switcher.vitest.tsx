/** @file 验证公共角色入口的空状态、恢复编号、唯一位置和顶栏高度清理。 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RoleSwitcher } from '@zaiji/game-assets';
import { AppTopbar } from '../../src/shared/components/AppTopbar';
import { AccountSwitcher } from '../../src/features/account-read/components/AccountSwitcher';
import { getChoiceTrigger } from './ui-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('没有角色时提供读取入口，不创建虚假选项或选择', () => {
  /** onChange 验证空状态不会擅自产生角色选择。 */
  const onChange = vi.fn();
  const onRead = vi.fn();
  render(<RoleSwitcher options={[]} value={null} onChange={onChange} onRead={onRead} />);
  fireEvent.click(screen.getByRole('button', { name: '读取数据' }));
  expect(onRead).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: '切换角色' })).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it('单个角色也保留顶栏身份入口，并将切换动作交给调用方', () => {
  /** onChange 与 options 是虚构身份，不依赖正式账号控制器。 */
  const onChange = vi.fn();
  const options = [{ value: 'local-role', label: '本地角色 · 测试区服' }];
  render(
    <AppTopbar
      breadcrumbs={['崽记', '工作台']}
      roleSwitcher={
        <RoleSwitcher options={options} value="local-role" onChange={onChange} onRead={vi.fn()} />
      }
    />,
  );
  /** header 验证入口归属于面包屑顶栏，而不是业务面板。 */
  const header = screen.getByRole('banner', { name: '应用顶栏' });
  fireEvent.click(getChoiceTrigger('切换角色', header));
  fireEvent.click(screen.getByRole('option', { name: '本地角色 · 测试区服' }));
  expect(onChange).toHaveBeenCalledWith('local-role');
  expect(within(header).getAllByRole('button', { name: '切换角色' })).toHaveLength(1);
});

it('正式账号适配器保持本地恢复的负编号，不当作无效进程丢弃', () => {
  /** selectAccount 验证内部恢复编号原样交给现有选择控制器。 */
  const selectAccount = vi.fn();
  render(
    <AccountSwitcher
      snapshots={{ [-7]: { name: '恢复角色', short_id: 1 }, 20: { name: '当前角色', short_id: 2 } }}
      activePid={20}
      selectAccount={selectAccount}
      onReading={vi.fn()}
    />,
  );
  fireEvent.click(getChoiceTrigger('切换角色'));
  fireEvent.click(screen.getByRole('option', { name: /恢复角色/ }));
  expect(selectAccount).toHaveBeenCalledWith(-7);
});

it('新用户无角色快照时不提前展示星标按钮，顶栏右侧全空时不渲染多余容器', () => {
  /** onToggle 验证无角色时不会渲染或触发主玩星标。 */
  const onToggle = vi.fn();
  render(
    <RoleSwitcher
      options={[]}
      value={null}
      onChange={vi.fn()}
      onRead={vi.fn()}
      primaryControl={{ isPrimary: false, onToggle }}
    />,
  );
  expect(screen.getByRole('button', { name: '读取数据' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /主玩号/ })).toBeNull();

  const { container } = render(
    <AppTopbar
      leading={<span data-testid="topbar-lead">开关</span>}
      breadcrumbs={['崽记', '设置']}
    />,
  );
  expect(container.querySelector('.app-topbar-context')).toBeNull();
  const topbarLeft = container.querySelector('.app-topbar-left');
  expect(topbarLeft?.querySelector('[data-testid="topbar-lead"]')).not.toBeNull();
  expect(topbarLeft?.querySelector('.app-breadcrumbs')).not.toBeNull();
});

it('账号切换器置顶主玩号并带 [主玩] 前缀，支持星标切换与缺失身份禁用提示', () => {
  /** onTogglePrimary 验证点击星标传入稳定身份键而非临时 PID。 */
  const onTogglePrimary = vi.fn();
  const { rerender } = render(
    <AccountSwitcher
      snapshots={{
        10: { name: '小号甲', server_id: 1, short_id: 101 },
        20: { name: '大号乙', server_id: 1, short_id: 102 },
        30: { name: '无身份角色' },
      }}
      activePid={20}
      primaryAccountKey="1:102"
      selectAccount={vi.fn()}
      onTogglePrimaryAccount={onTogglePrimary}
      onReading={vi.fn()}
    />,
  );
  const starButton = screen.getByRole('button', { name: '已设为主玩号（点击取消）' });
  expect(starButton.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(starButton);
  expect(onTogglePrimary).toHaveBeenCalledWith('1:102');

  fireEvent.click(getChoiceTrigger('切换角色'));
  /** options 验证主玩号已置顶排第一位且带清晰前缀标识。 */
  const options = screen.getAllByRole('option');
  expect(options[0].textContent).toContain('[主玩] 大号乙');
  expect(options[1].textContent).toContain('小号甲');

  /** 切到缺少 server_id:short_id 的角色时禁用星标并提示明确原因。 */
  rerender(
    <AccountSwitcher
      snapshots={{
        10: { name: '小号甲', server_id: 1, short_id: 101 },
        20: { name: '大号乙', server_id: 1, short_id: 102 },
        30: { name: '无身份角色' },
      }}
      activePid={30}
      primaryAccountKey="1:102"
      selectAccount={vi.fn()}
      onTogglePrimaryAccount={onTogglePrimary}
      onReading={vi.fn()}
    />,
  );
  const disabledStar = screen.getByRole('button', {
    name: '当前角色缺少区服或角色编号，暂无法设为主玩号',
  }) as HTMLButtonElement;
  expect(disabledStar.disabled).toBe(true);
});

it('顶栏换行后的真实高度用于停靠，卸载时恢复已有变量', () => {
  /** height、notify、disconnect 分别模拟实际布局高度、尺寸回调和资源清理。 */
  let height = 104;
  let notify = () => {};
  const disconnect = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, 800, height),
  );
  /** 只模拟尺寸通知，真实业务逻辑仍由 AppTopbar 及共享 Hook 执行。 */
  class Observer implements ResizeObserver {
    /** callback 为浏览器提供的尺寸回调。 */
    constructor(callback: ResizeObserverCallback) {
      notify = () => callback([], this);
    }
    /** 接收被观察节点，不模拟其布局。 */
    observe() {}
    /** 单独解除观察不产生额外事件。 */
    unobserve() {}
    /** 验证组件卸载后停止尺寸监听。 */
    disconnect = disconnect;
  }
  vi.stubGlobal('ResizeObserver', Observer);
  /** shell 是当前测试独有的应用壳，原变量必须在退出时恢复。 */
  const shell = document.createElement('div');
  shell.className = 'app-shell';
  shell.style.setProperty('--topbar-height', '72px');
  document.body.append(shell);
  /** view 渲染真实顶栏，观察回调可反复更新同一个壳变量。 */
  const view = render(<AppTopbar breadcrumbs={['崽记', '测试']} roleSwitcher={null} />, {
    container: shell,
  });
  expect(shell.style.getPropertyValue('--topbar-height')).toBe('104px');
  height = 136;
  notify();
  expect(shell.style.getPropertyValue('--topbar-height')).toBe('136px');
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(shell.style.getPropertyValue('--topbar-height')).toBe('72px');
  shell.remove();
});
