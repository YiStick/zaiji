// @vitest-environment jsdom
/** @file 覆盖启动页偏好智能判定存储与快照上限设置组件 ArchiveSettings 的边界分支。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchiveController } from '../../src/features/account-read/archives';
import { ArchiveSettings } from '../../src/features/settings/ArchiveSettings';
import {
  hasConfiguredMultiLaunch,
  readStartupPage,
  resolveStartupPage,
  startupPageStorageKey,
  subscribeStartupPage,
  writeStartupPage,
  writeStartupPagePreference,
} from '../../src/features/settings/startup-page-store';

describe('startup-page-store 智能默认与跨窗存储订阅', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('精准识别旧版自定义窗口字段与损坏 JSON，并按规则推导启动页', () => {
    expect(hasConfiguredMultiLaunch()).toBe(false);
    expect(readStartupPage()).toBe('windows');

    localStorage.setItem('zaiji-multi-presets-v1', '{broken');
    localStorage.setItem('pinganchong-multi-v1', '{broken');
    expect(hasConfiguredMultiLaunch()).toBe(false);

    const base = { id: '1', selected: true, title: '', width: 1280, height: 720, x: 0, y: 0 };
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({ root: '', profiles: [base, base] }),
    );
    expect(hasConfiguredMultiLaunch()).toBe(false);

    for (const custom of [
      { ...base, title: '大号' },
      { ...base, accountId: 'acc-1' },
      { ...base, width: 960 },
      { ...base, height: 540 },
      { ...base, x: 10 },
      { ...base, y: 20 },
      { ...base, selected: false },
    ]) {
      localStorage.setItem(
        'pinganchong-multi-v1',
        JSON.stringify({ root: '', profiles: [base, custom] }),
      );
      expect(hasConfiguredMultiLaunch()).toBe(true);
    }

    expect(resolveStartupPage('invalid')).toBe('workbench');
    expect(resolveStartupPage('reading')).toBe('reading');
  });

  it('读写偏好拒绝非法值，且 storage 事件只响应相关白名单键', () => {
    const listener = vi.fn();
    const unsub = subscribeStartupPage(listener);
    expect(writeStartupPagePreference('bad' as never)).toBe(false);
    expect(writeStartupPage('desktop-pet')).toBe(true);
    expect(readStartupPage()).toBe('desktop-pet');
    expect(writeStartupPagePreference('auto')).toBe(true);
    expect(localStorage.getItem(startupPageStorageKey)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated-key' }));
    expect(listener).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new StorageEvent('storage', { key: startupPageStorageKey }));
    expect(listener).toHaveBeenCalledTimes(3);
    unsub();
  });
});

describe('ArchiveSettings 快照上限校验与超额清理确认弹框', () => {
  it('覆盖非法输入警告、切换上限触发清理确认框与取消/确认流程', async () => {
    const changeLimit = vi.fn(async () => true);
    const makeRecord = (id: string, savedAt: string) => ({
      id,
      accountKey: '1:1',
      savedAt,
      snapshot: { name: '晴明', server_id: 1, short_id: 1 },
    });
    const archive: ArchiveController = {
      records: [
        makeRecord('r1', '2026-01-01T00:00:00Z'),
        makeRecord('r2', '2026-01-02T00:00:00Z'),
        makeRecord('r3', '2026-01-03T00:00:00Z'),
      ],
      limit: null,
      settingsReady: true,
      pending: 0,
      error: '上次保存失败',
      changeLimit,
      save: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
      reload: vi.fn(),
    } as unknown as ArchiveController;

    render(<ArchiveSettings archive={archive} busy={false} />);
    expect(screen.getByText('上次保存失败')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /最多保留/ }));
    const input = screen.getByLabelText('每个角色最多保留的快照份数');
    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.getByText('请输入大于 0 的整数。')).toBeTruthy();

    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: '保存快照设置' }));
    expect(screen.getByText('保存上限并清理旧快照？')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByText('保存上限并清理旧快照？')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '保存快照设置' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(changeLimit).toHaveBeenCalledWith(1));
    expect((await screen.findByRole('status')).textContent).toBe('快照设置已保存。');

    fireEvent.click(screen.getByRole('radio', { name: /不限制/ }));
    fireEvent.click(screen.getByRole('button', { name: '保存快照设置' }));
    await waitFor(() => expect(changeLimit).toHaveBeenCalledWith(null));
  });
});
