/** @file 覆盖连接弹框、单读弹框、账号卡片、契灵立绘、列表筛选与御魂/碎片卡片的边界分支。 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountConnectionDialog } from '../../src/features/account-read/components/AccountConnectionDialog';
import { AccountProfileCard } from '../../src/features/account-read/components/AccountProfileCard';
import { DatasetFilters } from '../../src/features/account-read/components/DatasetFilters';
import { FragmentGrid } from '../../src/features/account-read/components/FragmentGrid';
import { HunlingArtwork } from '../../src/features/account-read/components/HunlingArtwork';
import { SingleRoleReadDialog } from '../../src/features/account-read/components/SingleRoleReadDialog';
import { SoulGrid } from '../../src/features/account-read/components/SoulGrid';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('账号连接弹框、立绘与展示卡片边界分支', () => {
  it('AccountConnectionDialog 与 SingleRoleReadDialog 覆盖预览提示、查看跳转及失败态', async () => {
    const selectAccount = vi.fn();
    const onClose = vi.fn();
    const { unmount } = render(
      <AccountConnectionDialog
        account={{
          busy: false,
          clients: [{ pid: 201, window_title: '模拟端' }],
          selected: [201],
          toggleClient: vi.fn(),
          selectAll: vi.fn(),
          status: { 201: { state: 'success' } },
          snapshots: { 201: { name: '晴明' } },
          activePid: null,
          task: null,
          progress: null,
          error: '',
          read: vi.fn(async () => {}),
          readMode: 'preview',
          scan: vi.fn(async () => {}),
          selectAccount,
        }}
        onClose={onClose}
      />,
    );
    expect(screen.getByText(/检测到 1 个模拟客户端/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /查看/ }));
    expect(selectAccount).toHaveBeenCalledWith(201);
    expect(onClose).toHaveBeenCalled();
    unmount();

    const scan = vi.fn(async () => {});
    render(
      <SingleRoleReadDialog
        account={{
          data: { name: '晴明', server_id: 1, short_id: 8888 },
          activePid: null,
          snapshots: { 301: { name: '神乐' } },
          clients: [
            { pid: 301, window_title: '窗口一' },
            { pid: 302, window_title: '窗口二' },
          ],
          status: {},
          progress: null,
          error: '扫描失败',
          task: null,
          busy: false,
          readMode: 'desktop',
          scan,
          read: vi.fn(async () => {}),
        }}
        onClose={vi.fn()}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('AccountProfileCard、HunlingArtwork、DatasetFilters、SoulGrid 与 FragmentGrid 边界分支', () => {
    let mediaHandler: (() => void) | null = null;
    vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: false,
      media: '',
      onchange: null,
      addEventListener: (_: string, fn: EventListenerOrEventListenerObject) => {
        mediaHandler = typeof fn === 'function' ? () => fn(new Event('change')) : null;
      },
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList);

    const filterProps = {
      tab: 'items',
      query: '',
      position: 'all',
      soulAttribute: 'all',
      soulLevel: 'all',
      soulSuit: 'all',
      resourceFilter: 'all',
      fragmentCategory: 'all',
      hunlingFilters: { species: 'all', star: 'all', mark: 'all', skill: 'all' },
      lists: { souls: [], hunlings: [], items: [], heroes: [], fragments: [], pets: [] },
      setQuery: vi.fn(),
      setPosition: vi.fn(),
      setSoulAttribute: vi.fn(),
      setSoulLevel: vi.fn(),
      setSoulSuit: vi.fn(),
      setResourceFilter: vi.fn(),
      setFragmentCategory: vi.fn(),
      setHunlingFilters: vi.fn(),
      setPage: vi.fn(),
    } as unknown as Parameters<typeof DatasetFilters>[0];

    render(
      <>
        <AccountProfileCard
          snapshot={{ name: '', souls: [{ uid: 's1', suitId: 300010 }] }}
          active={false}
          busy={false}
          collectionIds={new Set<string>()}
          onOpen={vi.fn()}
        />
        <HunlingArtwork image="/assets/hunling/1" shiny />
        <DatasetFilters {...filterProps} />
        <SoulGrid rows={[{ name: undefined, position: undefined }]} />
        <FragmentGrid rows={[{ id: 1, name: undefined, amount: 5 }]} />
      </>,
    );
    act(() => {
      mediaHandler?.();
    });
    const resourceSelect = screen.queryByRole('combobox', { name: /资源状态|筛选/ });
    if (resourceSelect) fireEvent.change(resourceSelect, { target: { value: 'held' } });
    expect(screen.getByText('未识别角色')).toBeTruthy();
  });
});
