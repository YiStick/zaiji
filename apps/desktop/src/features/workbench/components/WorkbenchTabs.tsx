/** @file 工作台卡片标签，支持方向键及首尾定位，只控制可见视图。 */
import type { KeyboardEvent } from 'react';
import { Button } from '@zaiji/ui';
import type { WorkbenchView } from '../model/types';

/** 标签组的当前选择、数量和切换回调。 */
interface WorkbenchTabsProps {
  /** 当前视图及可选统计；勾玉、体力不相加，不为寄养标签设置混合总数。 */
  readonly view: WorkbenchView;
  readonly counts: Readonly<Partial<Record<WorkbenchView, string>>>;
  /** 更新当前视图，不修改任务或日期状态。 */
  readonly onChange: (view: WorkbenchView) => void;
}

/** 固定标签顺序同时决定键盘导航顺序。 */
const views: ReadonlyArray<{ id: WorkbenchView; label: string }> = [
  { id: 'daily', label: '每日任务' },
  { id: 'weekly', label: '每周任务' },
  { id: 'version', label: '版本活动' },
  { id: 'foster', label: '寄养累计' },
];

/** 展示工作台标签。@param props 当前视图、统计与切换操作。@returns 单一视图的可访问标签栏。 */
export function WorkbenchTabs({ view, counts, onChange }: WorkbenchTabsProps) {
  /** 处理标签专用按键。@param event 键盘事件。@param index 当前标签位置。@returns 无；保留组合键的浏览器行为。 */
  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    /** next 根据方向或首尾指令选择目标，不依赖当前元素宽度。 */
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % views.length;
    else if (event.key === 'ArrowLeft') next = (index + views.length - 1) % views.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = views.length - 1;
    else return;
    event.preventDefault();
    onChange(views[next].id);
    document.getElementById(`wb-view-${views[next].id}`)?.focus();
  }

  return (
    <div className="wb-card-tabs" role="tablist" aria-label="工作台内容">
      {views.map((entry, index) => (
        <Button
          key={entry.id}
          id={`wb-view-${entry.id}`}
          size="sm"
          variant="ghost"
          role="tab"
          tabIndex={view === entry.id ? 0 : -1}
          aria-selected={view === entry.id}
          aria-controls={`wb-panel-${entry.id}`}
          onClick={() => onChange(entry.id)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          {entry.label} {counts[entry.id] && <span>{counts[entry.id]}</span>}
        </Button>
      ))}
    </div>
  );
}
