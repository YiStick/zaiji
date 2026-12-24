/** @file 数据分类面板顶栏：渲染游戏资产各分类页签与对应总数。 */
import { Button } from '@zaiji/ui';
import { labels } from '../model/view-config';

/** 资源明细暂不开放入口；读取与归类数据仍保留。 */
export const DATA_PANEL_VISIBLE_LABELS = Object.keys(labels).filter((key) => key !== 'items');
/** 不在页签上展示总计数字的综合面板分类。 */
export const DATA_PANEL_NON_COUNT_TABS = new Set(['inventory', 'appearance', 'honors']);

/** DataPanelTopbar 的输入契约。 */
interface DataPanelTopbarProps {
  /** 当前激活的资产分类键。 */
  readonly tab: string;
  /** 各分类页签显示的总数量文案。 */
  readonly tabTotals: Readonly<Record<string, string>>;
  /** 切换分类页签回调。 */
  readonly onSelectTab: (key: string) => void;
}

/**
 * 渲染账号数据面板顶栏页签导航。
 * @param props 当前页签、分类计数及切换回调。
 * @returns 顶栏导航区。
 */
export function DataPanelTopbar({ tab, tabTotals, onSelectTab }: DataPanelTopbarProps) {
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
    </div>
  );
}
