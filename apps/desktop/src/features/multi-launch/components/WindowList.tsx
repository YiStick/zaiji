/** @file 窗口列表的搜索、状态筛选、新增与分页；勾选和进程状态仍由页面统一管理。 */
import { useId, useState, type ReactNode } from 'react';
import { Button, ChoiceMenu, Input, ListPagination, SectionHeader } from '@zaiji/ui';
import { paginationRange } from '../../../shared/pagination';
import type { InstanceStatus, WindowProfile } from '../model/window-types';

/** 状态筛选不将尚未查询的窗口误判为已停止。 */
type WindowFilter = 'all' | 'running' | 'stopped';

/** 窗口卡片每页数量可选档位与默认值。 */
const WINDOW_PAGE_SIZES = [8, 9, 12] as const;
type WindowPageSize = (typeof WINDOW_PAGE_SIZES)[number];
const DEFAULT_WINDOW_PAGE_SIZE: WindowPageSize = 12;

/** 运行状态筛选选项。 */
const WINDOW_FILTER_OPTIONS = [
  { value: 'all', label: '全部窗口' },
  { value: 'running', label: '运行中' },
  { value: 'stopped', label: '未运行' },
] as const;

/** WindowList 的输入与交互契约，各字段保留业务说明。 */
interface WindowListProps {
  /** 全部配置及按实例编号索引的进程状态。 */ profiles: WindowProfile[];
  states: Record<string, InstanceStatus>;
  /** 批量操作期间阻止新增。 */ busy: boolean;
  /** 新增配置；底层负责校验与最多五十个的限制。 */ onAdd: (count: number) => void;
  /** 页面组合的批量操作，统计和勾选始终覆盖所有分页。 */ toolbar: ReactNode;
  /** 使用原始列表序号生成卡片，不按筛选结果重新编号。 */ renderWindow: (
    profile: WindowProfile,
    index: number,
  ) => ReactNode;
}

/** 提供面向大量窗口的查找与分页，保留窗口原始序号。
 * @param props 已解析显示名称的配置、真实运行状态、新增及卡片渲染回调。
 * @returns 窗口配置列表和局部检索控件。
 */
export function WindowList({
  profiles,
  states,
  busy,
  onAdd,
  toolbar,
  renderWindow,
}: WindowListProps) {
  /** 新增数量、名称关键词与运行状态筛选只影响本列表。 */
  const filterId = useId();
  const [addCount, setAddCount] = useState(1);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<WindowFilter>('all');
  /** 页码与每页数量使用共享分页约定。 */
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<WindowPageSize>(DEFAULT_WINDOW_PAGE_SIZE);
  /** keyword 按标题匹配；index 始终保留配置中的真实序号。 */
  const keyword = query.trim().toLocaleLowerCase();
  const matches = profiles
    .map((profile, index) => ({ profile, index }))
    .filter(
      ({ profile }) =>
        (!keyword || profile.title.toLocaleLowerCase().includes(keyword)) &&
        (filter === 'all' ||
          (filter === 'running'
            ? states[profile.id]?.running === true
            : states[profile.id]?.running === false)),
    );
  /** current 与 visible 随筛选和删除自动收敛到有效页面。 */
  const { current } = paginationRange(matches.length, size, page);
  const visible = matches.slice(current * size, (current + 1) * size);
  /** 新增成功后清除筛选并定位末页，立即展示新创建的窗口。
   * @returns 无返回值。
   */
  function addWindows() {
    onAdd(addCount);
    if (!Number.isInteger(addCount) || addCount < 1 || addCount > 50 || profiles.length >= 50)
      return;
    setQuery('');
    setFilter('all');
    setPage(Math.floor((Math.min(50, profiles.length + addCount) - 1) / size));
  }
  return (
    <section className="panel multi-panel multi-windows" aria-label="窗口管理">
      <SectionHeader
        title="游戏窗口"
        className="multi-header"
        actions={
          <div className="multi-actions multi-add">
            <label>
              <span>新增数量</span>
              <Input
                className="multi-add-count"
                type="number"
                controlSize="sm"
                min={1}
                max={50}
                value={addCount}
                onChange={(event) => setAddCount(Number(event.target.value))}
              />
            </label>
            <Button
              variant="secondary"
              size="sm"
              onClick={addWindows}
              disabled={busy || profiles.length >= 50}
            >
              新增窗口
            </Button>
          </div>
        }
      />
      {toolbar}
      {profiles.length > 0 && (
        <div className="multi-list-filters">
          <label className="multi-window-search">
            <span>查找窗口</span>
            <Input
              type="search"
              controlSize="sm"
              placeholder="搜索窗口名、角色或区服"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <div className="multi-filter-field">
            <label htmlFor={filterId}>运行状态</label>
            <ChoiceMenu
              id={filterId}
              ariaLabel="运行状态"
              size="sm"
              className="multi-filter-choice"
              value={filter}
              options={WINDOW_FILTER_OPTIONS}
              onChange={(next) => {
                setFilter(next);
                setPage(0);
              }}
            />
          </div>
        </div>
      )}
      {profiles.length > 0 && (
        <p className="multi-list-summary">
          显示 {matches.length} / {profiles.length} 个窗口
          {profiles.length > size && <span>勾选状态跨页保留，批量操作包含全部勾选窗口。</span>}
        </p>
      )}
      <div className="multi-window-grid">
        {visible.map(({ profile, index }) => renderWindow(profile, index))}
      </div>
      {profiles.length === 0 ? (
        <div className="multi-empty">
          <strong>添加第一个游戏窗口</strong>
          <p>点击“新增窗口”，设置窗口尺寸后即可启动。</p>
        </div>
      ) : (
        matches.length === 0 && (
          <div className="multi-empty">
            <strong>没有匹配的窗口</strong>
            <p>更换关键词或运行状态，查找其他窗口。</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setQuery('');
                setFilter('all');
                setPage(0);
              }}
            >
              显示全部窗口
            </Button>
          </div>
        )
      )}
      <ListPagination
        className="pagination"
        total={matches.length}
        page={current + 1}
        pageSize={size}
        hideOnSinglePage
        pageSizeOptions={WINDOW_PAGE_SIZES}
        onPageChange={(nextPage) => setPage(nextPage - 1)}
        onPageSizeChange={(nextSize) => {
          const matched = WINDOW_PAGE_SIZES.find((item) => item === nextSize);
          if (matched != null) {
            setSize(matched);
            setPage(0);
          }
        }}
      />
      <details className="multi-help">
        <summary>多开使用说明</summary>
        <p>
          最多保存 50
          个窗口配置，同时运行数量取决于设备性能。窗口尺寸按内容区域统计，标题栏和边框另计。
        </p>
        <p>
          绑定账号首次启动后请自行登录，登录失效时在原窗口重新登录。角色可进入庭院后主动读取核对。
        </p>
        <p>重启崽记后自动恢复已关联的游戏窗口，保留当前尺寸和位置。</p>
      </details>
    </section>
  );
}
