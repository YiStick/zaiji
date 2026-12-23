/** @file 验证 W3.1 批次 A：数据档案 8 域同步/多号对比/快照导入导出与预设配速契灵总览。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadingPage } from '../../src/app/ReadingPage';
import { buildScopedSnapshotExportJson } from '../../src/features/account-read/components/SnapshotJsonModal';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { PlayerPlansPage } from '../../src/features/team-presets/PlayerPlansPage';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

const snapA: AccountSnapshot = {
  name: '晴明大号',
  server_id: 10001,
  short_id: 1001,
  pvpScore: 2850,
  captured_at: '2026-12-04T12:00:00Z',
  items: [
    { id: 900002, name: '勾玉', amount: 12800 },
    { id: 900003, name: '体力', amount: 6400 },
  ],
  collected_hero_ids: [335, 345, 255],
  souls: [{ uid: 's1', suitId: 300010, name: '招财猫', strongLevel: 15, equipId: 120006 }],
  hunlings: [{ uid: 'hl-1', id: 100, name: '镇墓兽', lv: 15, star: 5 }],
  heroes: [
    { heroUid: '10', heroId: 10, name: '晴明', level: 60 },
    { heroUid: 'h1', heroId: 335, name: '不知火', level: 40, star: 6 },
  ],
  team_presets: {
    groups: [{ id: 'g1', name: '日常速刷', teamIds: ['t1'] }],
    teams: [
      {
        id: 't1',
        name: '魂土一队',
        onmyojiUid: '10',
        hunlingUid: 'hl-1',
        heroUids: ['h1'],
        loadouts: { h1: { source: 'preset', uids: ['s1'] } },
      },
    ],
    equipmentError: null,
  },
};

const snapB: AccountSnapshot = {
  name: '神乐小号',
  server_id: 10002,
  short_id: 1002,
  pvpScore: null,
  errors: { items: '资源读取超时' },
};

function makeAccountState(data: AccountSnapshot | null = snapA): AccountReadState {
  return {
    data,
    snapshots: { 101: snapA, 102: snapB },
    activePid: 101,
    primaryAccountKey: '10001:1001',
    busy: false,
    historyView: null,
    selectAccount: vi.fn(),
    selectHistory: vi.fn(),
    togglePrimaryAccount: vi.fn(),
    deleteAccount: vi.fn(async () => true),
    archive: {
      records: [],
      loaded: true,
      error: '',
      limit: null,
      settingsReady: true,
      pending: 0,
      save: vi.fn(async () => {}),
      remove: vi.fn(async () => true),
      updateLimit: vi.fn(async () => true),
    },
  } as unknown as AccountReadState;
}

describe('W3.1 批次 A（数据档案 / 玩家方案 2.0 升级）', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('数据档案支持 8 域局部刷新控制、诚实四态多号对比与分域快照 JSON 导入导出', async () => {
    const account = makeAccountState();
    const onDetect = vi.fn();

    render(
      <ReadingPage
        account={account}
        knownRoles={[]}
        openAssets={vi.fn()}
        onDetectClients={onDetect}
      />,
    );

    // 1. 展开 8 域局部刷新并触发
    fireEvent.click(screen.getByRole('button', { name: '8 域局部刷新' }));
    fireEvent.click(screen.getByRole('button', { name: '局部刷新 (8)' }));
    expect(onDetect).toHaveBeenCalledTimes(1);

    // 2. 多账号横向对比弹框展示诚实四态（ready / unread / failed）
    fireEvent.click(screen.getByRole('button', { name: '多账号对比 (2)' }));
    const compareDialog = await screen.findByRole('dialog', { name: '多角色横向练度对比' });
    expect(within(compareDialog).getByText('2850')).toBeTruthy();
    expect(within(compareDialog).getByText('12800')).toBeTruthy();
    expect(within(compareDialog).getAllByText('未读取').length).toBeGreaterThan(0);
    expect(within(compareDialog).getAllByText('读取失败').length).toBeGreaterThan(0);
    fireEvent.click(within(compareDialog).getByRole('button', { name: '关闭弹窗' }));

    // 3. 快照分域文件导出与 v1/v2 文件安全导入（零巨型 textarea 渲染）
    const exported = buildScopedSnapshotExportJson(snapA, ['profile', 'souls']);
    expect(exported).toContain('"schemaVersion": 2');
    expect(exported).toContain('招财猫');

    fireEvent.click(screen.getByRole('button', { name: '快照导入 / 导出' }));
    const jsonDialog = await screen.findByRole('dialog', {
      name: '角色快照 JSON 导入与分域导出',
    });
    expect(jsonDialog.querySelector('textarea')).toBeNull();
    expect(within(jsonDialog).getByText('晴明大号')).toBeTruthy();

    fireEvent.click(within(jsonDialog).getByRole('button', { name: '导入快照 JSON' }));
    const fileInput = jsonDialog.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();
    const jsonFile = new File([exported], 'snap-a.json', { type: 'application/json' });
    Object.defineProperty(jsonFile, 'text', { value: async () => exported });
    fireEvent.change(fileInput, { target: { files: [jsonFile] } });

    const confirmBtn = await within(jsonDialog).findByRole('button', { name: '确认导入' });
    expect(within(jsonDialog).getByText('兼容 v2')).toBeTruthy();
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(account.archive.save).toHaveBeenCalledTimes(1);
    });
  });

  it('玩家方案支持展开独立预设配速条与契灵四态核验标签', async () => {
    const account = makeAccountState();
    render(<PlayerPlansPage account={account} goToReading={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '配速与契灵总览' }));
    const stripRegion = screen.getByRole('region', { name: '预设配速与契灵核验总览' });
    expect(within(stripRegion).getByText(/日常速刷 \/ 魂土一队/)).toBeTruthy();
    expect(within(stripRegion).getByText(/契灵：镇墓兽 \(15级·5★\)/)).toBeTruthy();
  });
});
