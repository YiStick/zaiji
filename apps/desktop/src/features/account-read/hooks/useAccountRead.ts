/**
 * @file 管理账号读取与筛选条件，资产转换由按需加载的页面执行。
 */
import { useCallback, useMemo, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { defaultHunlingFilters } from '../../assets/hunling-filters';
import type { AccountReader } from '../services/account-reader';
import { useBatchAccounts } from './useBatchAccounts';

/** 卡片列表支持的每页数量。 */
export type CardPageSize = 8 | 9 | 12;
/** 卡片列表默认每页显示十二项。 */
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;

/**
 * 管理账号读取和表格筛选状态；所有交互回调与返回对象经记忆化稳定引用，避免无关页面重渲染。
 * @param reader 可选的网页联调读取来源。
 * @returns 连接操作、账号数据及表格所需的筛选状态。
 */
export function useAccountRead(reader?: AccountReader) {
  /** batch：客户端检测、勾选、批量进度和账号快照状态。 */
  const batch = useBatchAccounts(reader);
  const { selectLatest, viewHistory, read: batchRead } = batch;
  /** tab 默认查看式神；query、page、position 为切换页面后仍保留的查询、分页与位置筛选。 */
  const [tab, setTab] = useState('heroes');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  /** 卡片列表共享每页数量，表格仍使用各自默认数量。 */
  const [cardPageSize, setCardPageSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  const [position, setPosition] = useState('all');
  /** 御魂强化等级和套装的筛选值。 */
  const [soulLevel, setSoulLevel] = useState('all');
  const [soulSuit, setSoulSuit] = useState('all');
  /** 两件套属性或首领御魂筛选。 */
  const [soulAttribute, setSoulAttribute] = useState('all');
  /** 资源明细按数量或名称识别状态筛选。 */
  const [resourceFilter, setResourceFilter] = useState('all');
  /** fragmentCategory 为碎片的当前稀有度或联动筛选。 */
  const [fragmentCategory, setFragmentCategory] = useState('全部');
  /** hunlingFilters 为契灵品级、角色与种类的组合筛选。 */
  const [hunlingFilters, setHunlingFilters] = useState(defaultHunlingFilters);

  /** 清除账号切换或重新读取后不再适用的筛选条件。 */
  const resetFilters = useCallback((): void => {
    setPage(0);
    setQuery('');
    setPosition('all');
    setSoulLevel('all');
    setSoulSuit('all');
    setSoulAttribute('all');
    setResourceFilter('all');
    setFragmentCategory('全部');
    setHunlingFilters(defaultHunlingFilters);
  }, []);

  /** 切换分类并统一清理筛选，不改变共享的每页数量。 */
  const selectTab = useCallback(
    (next: string): void => {
      setTab(next);
      resetFilters();
    },
    [resetFilters],
  );

  /** 切换当前账号，并清除上一账号的筛选条件。 */
  const selectAccount = useCallback(
    (pid: number): void => {
      selectLatest(pid);
      resetFilters();
    },
    [selectLatest, resetFilters],
  );

  /** 打开历史快照并清除上一份资产的筛选条件。 */
  const selectHistory = useCallback(
    (pid: number, snapshot: AccountSnapshot): void => {
      viewHistory(pid, snapshot);
      resetFilters();
    },
    [viewHistory, resetFilters],
  );

  /** 顺序读取选择的进程，并重置表格筛选。 */
  const readAccounts = useCallback(
    async (pids: number[]): Promise<void> => {
      await batchRead(pids);
      resetFilters();
    },
    [batchRead, resetFilters],
  );

  return useMemo(
    () => ({
      ...batch,
      read: readAccounts,
      selectAccount,
      selectHistory,
      tab,
      selectTab,
      query,
      setQuery,
      page,
      setPage,
      position,
      setPosition,
      soulLevel,
      setSoulLevel,
      soulSuit,
      setSoulSuit,
      soulAttribute,
      setSoulAttribute,
      resourceFilter,
      setResourceFilter,
      fragmentCategory,
      setFragmentCategory,
      hunlingFilters,
      setHunlingFilters,
      cardPageSize,
      setCardPageSize,
    }),
    [
      batch,
      readAccounts,
      selectAccount,
      selectHistory,
      tab,
      selectTab,
      query,
      page,
      position,
      soulLevel,
      soulSuit,
      soulAttribute,
      resourceFilter,
      fragmentCategory,
      hunlingFilters,
      cardPageSize,
    ],
  );
}
