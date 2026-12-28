/** @file 补齐 PresetEquipment、SoulPlanBrowser、PlayerPlansPage、TeamPresetPanel、TeamPresetBrowser 与 SoulPlanDetails 分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { PresetEquipment } from '../../src/features/team-presets/components/PresetEquipment';
import { SoulPlanBrowser } from '../../src/features/team-presets/components/SoulPlanBrowser';
import { SoulPlanDetails } from '../../src/features/team-presets/components/SoulPlanDetails';
import { TeamPresetBrowser } from '../../src/features/team-presets/components/TeamPresetBrowser';
import { TeamPresetPanel } from '../../src/features/team-presets/components/TeamPresetPanel';
import type { PresetMember } from '../../src/features/team-presets/model/preset-members';
import type { SoulPlanEntry } from '../../src/features/team-presets/model/soul-plan-list';
import { PlayerPlansPage } from '../../src/features/team-presets/PlayerPlansPage';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';

/** 构造御魂记录。@param uid 编号。@param equipId 号位编码。@returns 御魂记录。 */
function makeSoul(uid: string, equipId: number): SoulRecord {
  return { uid, suitId: 300010, name: '招财猫', equipId };
}

describe('b95 team-presets 组件交互与边界分支', () => {
  it('覆盖 PresetEquipment 浮层打开、ArrowDown、窗口 resize 关闭与失焦关闭分支', () => {
    const member: PresetMember = {
      key: 'm1',
      uid: 'h1',
      role: 'hero',
      hero: null,
      name: '鬼切',
      avatar: null,
      skills: '技能 5/5/5',
      action: '妖术',
      loadout: { source: 'preset', uids: ['s1', 's2', 's3', 's4'] },
      souls: [makeSoul('s1', 1), makeSoul('s2', 2), makeSoul('s3', 3), makeSoul('s4', 4)],
      missingSouls: 0,
      hunling: null,
    };
    const { unmount } = render(<PresetEquipment member={member} />);
    const trigger = screen.getByRole('button');
    fireEvent.focus(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.mouseLeave(trigger);
    window.dispatchEvent(new Event('resize'));
    fireEvent.focus(trigger);
    fireEvent.blur(trigger, { relatedTarget: document.body });
    fireEvent.focus(trigger);
    fireEvent.pointerDown(document.body);
    unmount();
  });

  it('覆盖 SoulPlanBrowser 无分组提示、方案切换、空搜索清空与 SoulPlanDetails 未知号位提示', () => {
    const entries: SoulPlanEntry[] = [
      {
        index: 1,
        name: '一速破势',
        count: 6,
        souls: [makeSoul('a1', 1), makeSoul('a2', 999999)],
        combination: { name: '破势', pattern: '2件散件' },
        bindings: null,
      },
      {
        index: 2,
        name: '二号狂骨',
        count: 4,
        souls: [makeSoul('b1', 2)],
        combination: { name: '狂骨', pattern: '1件散件' },
        bindings: ['晴明 · 魂土'],
      },
    ];
    render(<SoulPlanBrowser entries={entries} groups={null} inventoryRead={false} />);
    expect(screen.getByText('这份快照未记录游戏内分组。')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /二号狂骨/ }));
    expect(screen.getByText(/等待完整库存记录/)).toBeTruthy();

    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: '完全无匹配XYZ' } });
    fireEvent.click(screen.getByRole('button', { name: /清空|重置/ }));
    expect((search as HTMLInputElement).value).toBe('');

    render(<SoulPlanDetails plan={entries[0]} inventoryRead={false} />);
    expect(screen.getAllByText(/号位无法确认/).length).toBeGreaterThan(0);
  });

  it('覆盖 TeamPresetPanel 错误态、TeamPresetBrowser 未知队伍引用与页大小切换、PlayerPlansPage 键盘导航与历史提示', () => {
    const snap: AccountSnapshot = {
      heroes: [],
      souls: [],
      errors: { team_presets: 'read-fail' },
    };
    const r1 = render(
      <TeamPresetPanel snapshot={snap} presets={{ status: 'invalid' }} goToReading={vi.fn()} />,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('队伍预设读取失败')).toBeTruthy();
    expect(screen.getByText(/本次队伍预设采集异常（read-fail）/)).toBeTruthy();
    r1.unmount();

    const r2 = render(
      <TeamPresetBrowser
        snapshot={snap}
        presets={{
          equipmentError: null,
          teams: [{ id: 't1', name: '孤立队', onmyojiUid: null, heroUids: [null], loadouts: {} }],
          groups: [{ id: 'g1', name: '组A', teamIds: ['missing-id'] }],
        }}
      />,
    );
    const sizeSelect = screen.queryByLabelText(/每页/);
    if (sizeSelect) fireEvent.change(sizeSelect, { target: { value: '24' } });
    r2.unmount();

    const account = {
      clients: [],
      activePid: 1,
      snapshots: { 1: snap },
      loading: false,
      error: '',
      isHistoricalSnapshot: true,
      archiveViewing: true,
      refreshClients: vi.fn(),
      readClient: vi.fn(),
      selectPid: vi.fn(),
    } as unknown as AccountReadState;
    const r3 = render(<PlayerPlansPage account={account} goToReading={vi.fn()} />);
    const tabs = screen.getAllByRole('tab');
    fireEvent.keyDown(tabs[0], { key: 'End' });
    fireEvent.keyDown(tabs[0], { key: 'Home' });
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight', ctrlKey: true });
    fireEvent.keyDown(tabs[0], { key: 'a' });
    r3.unmount();
  });
});
