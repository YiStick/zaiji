/** @file 覆盖账号客户端列表、御魂筛选、限时资源、角色网格、契灵网格与资源卡片边界分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccountClientList } from '../../src/features/account-read/components/AccountClientList';
import { HunlingGrid } from '../../src/features/account-read/components/HunlingGrid';
import { ResourceCard } from '../../src/features/account-read/components/ResourceCard';
import { RoleGrid } from '../../src/features/account-read/components/RoleGrid';
import { SoulFilters } from '../../src/features/account-read/components/SoulFilters';
import { TimedResourceInventory } from '../../src/features/account-read/components/TimedResourceInventory';

describe('账号客户端列表与资源/御魂/契灵展示网格边界分支', () => {
  it('AccountClientList、SoulFilters、TimedResourceInventory、RoleGrid、HunlingGrid 与 ResourceCard 边界', () => {
    const toggleClient = vi.fn();
    const onView = vi.fn();
    render(
      <>
        <AccountClientList
          clients={[{ pid: 100, window_title: '阴阳师-1' }]}
          account={{
            selected: [],
            busy: false,
            snapshots: { 100: { name: '晴明' } },
            status: { 100: { state: 'failed', error: '超时' } },
            activePid: null,
            toggleClient,
            selectAll: vi.fn(),
            read: vi.fn(),
          }}
          onView={onView}
        />
        <SoulFilters
          rows={[
            { suitId: 300010, name: '未识别御魂' },
            { suitId: null, name: null },
          ]}
          level="all"
          suit="all"
          onLevel={vi.fn()}
          onSuit={vi.fn()}
        />
        <TimedResourceInventory items={null} />
        <TimedResourceInventory
          items={[
            { id: 1, name: '限时体力', amount: 2, variant: '活动款', expireAt: 1796100000 },
            { id: 2, name: '限时结界卡', amount: 1, expireAt: null },
          ]}
        />
        <RoleGrid rows={[{ name: null, heroId: undefined }]} />
        <HunlingGrid
          rows={[
            { uid: 'h1', name: '镇墓兽', marks: [{ id: 999999, count: 1 }] },
            { uid: 'h2', name: '火灵', marks: null },
          ]}
        />
        <ResourceCard name="测试未知资源" unavailable={false} />
        <ResourceCard name="限时体力" item={{ id: 2, name: '限时体力', amount: 1 }} />
      </>,
    );
    const clientBoxes = screen.getAllByRole('checkbox');
    fireEvent.click(clientBoxes[1]);
    expect(toggleClient).toHaveBeenCalledWith(100);
    fireEvent.click(screen.getByRole('button', { name: /查看/ }));
    expect(onView).toHaveBeenCalledWith(100);
    expect(screen.getByText('资源尚未读取。')).toBeTruthy();
    expect(screen.getByText('术印未读取')).toBeTruthy();
  });
});
