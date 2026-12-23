/** @file 数据分类面板共享的输入契约。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { useAccountLists } from '../hooks/useAccountLists';
/** 数据面板从账号读取 Hook 中使用的状态及操作。 */
export type DataPanelProps = Pick<
  ReturnType<typeof useAccountLists>,
  | 'tab'
  | 'selectTab'
  | 'lists'
  | 'setPage'
  | 'setQuery'
  | 'setPosition'
  | 'position'
  | 'soulAttribute'
  | 'setSoulAttribute'
  | 'soulLevel'
  | 'setSoulLevel'
  | 'soulSuit'
  | 'setSoulSuit'
  | 'resourceFilter'
  | 'setResourceFilter'
  | 'fragmentCategory'
  | 'setFragmentCategory'
  | 'hunlingFilters'
  | 'setHunlingFilters'
  | 'cardPageSize'
  | 'setCardPageSize'
  | 'query'
  | 'failureKey'
  | 'filtered'
  | 'current'
  | 'pages'
  | 'pageSize'
> & {
  /** 当前查看的已读取账号快照。 */
  data: AccountSnapshot;
};
