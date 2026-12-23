/** @file 数据分类面板顶栏：渲染分类页签与式神宽表/卡片视图切换。 */
import { Button, SegmentedControl } from '@zaiji/ui';
import { labels } from '../model/view-config';

/** 资源明细暂不开放入口；读取与归类数据仍保留。 */
export const DATA_PANEL_VISIBLE_LABELS = Object.keys(labels).filter((key) => key !== 'items');
/** 不在页签上展示总计数字的综合面板分类。 */
export const DATA_PANEL_NON_COUNT_TABS = new Set(['inventory', 'appearance', 'honors']);

/** DataPanelTopbar 的输入契约。 */
interface DataPanelTopbarProps {
  readonly tab: string;
  readonly tabTotals: Readonly<Record<string, string>>;
  readonly heroViewMode: 'table' | 'cards';
  readonly onSelectTab: (key: string) => void;
  readonly onHeroViewModeChange: (mode: 'table' | 'cards') => void;
}

/**
 * 渲染账号数据面板顶栏页签与式神展示视图切换器。
 * @param props 当前页签、分类计数、式神视图模式及变更回调。
 * @returns 顶栏导航区。
 */
export function DataPanelTopbar({
  tab,
  tabTotals,
  heroViewMode,
  onSelectTab,
  onHeroViewModeChange,
}: DataPanelTopbarProps) {
  return (
    <div className="data-panel-topbar">
      <div className="tabs" role="tablist">
        {DATA_PANEL_VISIBLE_LABELS.map((key) => (
          <Button
            variant="ghost"
            size="sm"
            role="tab"
            aria-selected={tab === key}
            className={`tab z-focusable ${tab === key ? 'active' : ''}`}
            key={key}
            onClick={() => onSelectTab(key)}
          >
            {labels[key]}
            {!DATA_PANEL_NON_COUNT_TABS.has(key) && (
              <span
                className="z-num"
                title={key === 'items' ? '已读取的资源条目数' : '当前账号总数量'}
              >
                {tabTotals[key]}
              </span>
            )}
          </Button>
        ))}
      </div>
      {tab === 'heroes' && (
        <SegmentedControl<'table' | 'cards'>
          ariaLabel="式神展示视图"
          value={heroViewMode}
          onChange={onHeroViewModeChange}
          options={[
            { value: 'table', label: '宽表' },
            { value: 'cards', label: '卡片' },
          ]}
        />
      )}
    </div>
  );
}
