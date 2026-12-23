/** @file 验证虚拟定位页动态 LBS 活动高亮置顶、往期时间倒排、内置展馆秒填、地理编码与手动同步公告。 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  OfficialNotice,
  OfficialNoticeState,
} from '../../src/features/workbench/official-notices';
import { VirtualLocationPage } from '../../src/features/virtual-location/VirtualLocationPage';

/** 模拟 Tauri 命令、公告存储、地图与地标地理编码服务。 */
const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  refresh: vi.fn<(force?: boolean) => Promise<void>>(async () => undefined),
  canFetch: vi.fn(() => true),
  searchPlace: vi.fn(),
  noticeState: {
    notices: [] as readonly OfficialNotice[],
    checkedAt: null as number | null,
    phase: 'idle' as const,
  } as OfficialNoticeState,
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke, isTauri: () => true }));
vi.mock('../../src/features/virtual-location/LocationMap', () => ({
  LocationMap: () => <div data-testid="mock-map" />,
}));
vi.mock('../../src/features/workbench/official-notices', () => ({
  OFFICIAL_NOTICE_CHECK_TIME: '07:00',
  canFetchOfficialNotices: () => mocks.canFetch(),
  officialNoticeStore: {
    subscribe: () => () => undefined,
    getSnapshot: () => mocks.noticeState,
    refresh: (force?: boolean) => mocks.refresh(force),
  },
}));
vi.mock('../../src/features/virtual-location/location-search', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/features/virtual-location/location-search')>();
  return { ...actual, searchPlace: (query: string) => mocks.searchPlace(query) };
});

/** 构造一条携带 LBS 活动的官网公告测试样本。 */
function makeNotice(maintenance: string, lbsEvents: OfficialNotice['lbsEvents']): OfficialNotice {
  return {
    title: `${maintenance} 维护更新公告`,
    url: `https://yys.163.com/news/update/${maintenance}.html`,
    published: maintenance,
    maintenance,
    activities: [],
    lbsEvents,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-11-28T10:00:00+08:00'));
  mocks.invoke.mockReset().mockResolvedValue([]);
  mocks.refresh.mockReset().mockResolvedValue(undefined);
  mocks.canFetch.mockReset().mockReturnValue(true);
  mocks.searchPlace.mockReset();
  mocks.noticeState = { notices: [], checkedAt: null, phase: 'idle' };
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it('当期 LBS 活动置顶高亮排首位，内置展馆秒填坐标且不发起网络查询；往期地点按时间倒排', async () => {
  mocks.noticeState = {
    checkedAt: Date.parse('2026-11-25T07:05:00+08:00'),
    phase: 'idle',
    notices: [
      makeNotice('2026-11-25', [
        {
          title: 'CP31 现世鬼王',
          start: '2026-11-27',
          end: '2026-11-30',
          locations: ['上海新国际博览中心'],
        },
        {
          title: '冬日现世妖约',
          start: '2026-12-05',
          end: '2026-12-06',
          locations: ['杭州天目里'],
        },
        {
          title: '全国茶饮联动鬼王',
          start: '2026-11-26',
          end: '2026-12-10',
          locations: [],
          detail: '全国指定主题门店同步开启',
        },
      ]),
      makeNotice('2026-11-04', [
        { title: '往期秋祭鬼王', start: '2026-11-01', end: '2026-11-03', locations: ['广州塔'] },
      ]),
      makeNotice('2026-11-18', [
        {
          title: '往期萤火虫漫展',
          start: '2026-11-15',
          end: '2026-11-17',
          locations: ['广州保利世贸博览馆'],
        },
      ]),
    ],
  };

  render(<VirtualLocationPage />);
  /** 页面挂载时不主动请求公告刷新。 */
  expect(mocks.refresh).not.toHaveBeenCalled();

  /** 当期高亮区位于最前，且「进行中」排在「即将开启」之前。 */
  const featured = screen.getByLabelText('当期 LBS 活动');
  const cards = within(featured).getAllByRole('article');
  expect(cards).toHaveLength(3);
  expect(within(cards[0]).getByText('进行中')).toBeTruthy();
  expect(within(cards[0]).getByText('CP31 现世鬼王')).toBeTruthy();
  expect(within(cards[2]).getByText('即将开启')).toBeTruthy();
  expect(within(cards[1]).getByText('全国指定主题门店同步开启')).toBeTruthy();
  expect(within(cards[1]).getByRole('link', { name: '查看官方公告' }).getAttribute('href')).toBe(
    'https://yys.163.com/news/update/2026-11-25.html',
  );

  /** 内置展馆一键秒填 WGS84 坐标，不触发网络地理编码。 */
  fireEvent.click(within(featured).getByRole('button', { name: '上海新国际博览中心' }));
  expect((screen.getByLabelText('地点备注') as HTMLInputElement).value).toBe('上海新国际博览中心');
  expect(Number((screen.getByLabelText('纬度') as HTMLInputElement).value)).toBeGreaterThan(31);
  expect(mocks.searchPlace).not.toHaveBeenCalled();

  /** 往期 LBS 活动排在 10 个常用城市预设之前，且按时间严格倒排（11/15 在 11/01 前）。 */
  const presetsBar = screen.getByLabelText('常用位置');
  const buttons = within(presetsBar).getAllByRole('button');
  expect(buttons[0].textContent).toContain('广州保利世贸博览馆');
  expect(buttons[0].textContent).toContain('往期 11/15');
  expect(buttons[1].textContent).toContain('广州塔');
  expect(buttons[1].textContent).toContain('往期 11/01');
  expect(buttons[2].textContent).toBe('上海·人民广场');
});

it('新地标自动地理编码定位，解析失败回填搜索框并提示；手动点击同步周三公告触发强制刷新', async () => {
  mocks.noticeState = {
    checkedAt: Date.parse('2026-11-25T07:05:00+08:00'),
    phase: 'idle',
    notices: [
      makeNotice('2026-11-25', [
        {
          title: '限定快闪现世鬼王',
          start: '2026-11-27',
          end: '2026-11-30',
          locations: ['苏州中心商场', '神秘未知驿站'],
        },
      ]),
    ],
  };

  render(<VirtualLocationPage />);
  mocks.searchPlace.mockResolvedValueOnce({ name: '苏州中心商场', lat: 31.3189, lng: 120.6742 });
  fireEvent.click(screen.getByRole('button', { name: '苏州中心商场' }));
  await waitFor(() =>
    expect((screen.getByLabelText('纬度') as HTMLInputElement).value).toBe('31.318900'),
  );
  expect(mocks.searchPlace).toHaveBeenCalledWith('苏州中心商场');

  /** 地理编码返回 null 时回填搜索框并弹出清晰中文提示。 */
  mocks.searchPlace.mockResolvedValueOnce(null);
  fireEvent.click(screen.getByRole('button', { name: '神秘未知驿站' }));
  expect(await screen.findByText(/未自动解析到「神秘未知驿站」的坐标/)).toBeTruthy();
  expect((screen.getByLabelText('搜索地点') as HTMLInputElement).value).toBe('神秘未知驿站');

  /** 手动点击「同步周三公告」触发强制刷新。 */
  fireEvent.click(screen.getByRole('button', { name: '同步周三公告' }));
  expect(mocks.refresh).toHaveBeenCalledWith(true);
});

it('无 LBS 活动时显示温和空态摘要并保留 10 个常用城市预设', () => {
  mocks.noticeState = {
    checkedAt: Date.parse('2026-11-25T07:05:00+08:00'),
    phase: 'idle',
    notices: [],
  };
  render(<VirtualLocationPage />);
  expect(screen.getByText(/本周公告暂无新 LBS 活动 · 上次同步 11\/25/)).toBeTruthy();
  expect(screen.queryByLabelText('当期 LBS 活动')).toBeNull();
  expect(within(screen.getByLabelText('常用位置')).getAllByRole('button')).toHaveLength(10);
});
