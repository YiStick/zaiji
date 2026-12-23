/** @file 结界卡合成工作区顶栏：承载库存推荐/游戏内方案页签及顺序冲突、缺失方案、导入方案码入口。 */
import type { KeyboardEvent } from 'react';
import { Badge, Button } from '@zaiji/ui';

/** 页签和键盘导航的稳定次序。 */
export const SYNTHESIS_VIEWS = [
  { id: 'stock', label: '库存推荐' },
  { id: 'game', label: '游戏内方案' },
] as const;

/** 工作区页签标识。 */
export type SynthesisView = (typeof SYNTHESIS_VIEWS)[number]['id'];

/** 顶栏的页签与操作入口属性。 */
interface SynthesisWorkspaceBarProps {
  /** 标签与面板共享的无障碍命名空间。 */
  readonly tabId: string;
  /** 当前激活页签。 */
  readonly view: SynthesisView;
  /** 是否存在已识别角色（决定是否显示游戏方案操作按钮）。 */
  readonly hasRole: boolean;
  /** 是否已有已导入方案与优化结果（决定是否显示顺序冲突/缺失方案入口）。 */
  readonly hasOptimization: boolean;
  /** 检测到的逆序抢料冲突条数；大于 0 时展示告警入口。 */
  readonly orderConflictCount: number;
  /** 当前缺失方案条数。 */
  readonly missingCount: number;
  /** 当前库存是否可排出合成计划。 */
  readonly hasPlan: boolean;
  /** 切换页签回调。 */
  readonly onViewChange: (view: SynthesisView) => void;
  /** 打开顺序冲突弹框。 */
  readonly onOpenConflicts: () => void;
  /** 打开缺失方案弹框。 */
  readonly onOpenMissing: () => void;
  /** 打开导入方案码弹框。 */
  readonly onOpenImport: () => void;
}

/** 渲染工作区顶栏。@param props 页签状态及顺序冲突/缺失方案/导入按钮回调。@returns 顶栏导航与操作区。 */
export function SynthesisWorkspaceBar({
  tabId,
  view,
  hasRole,
  hasOptimization,
  orderConflictCount,
  missingCount,
  hasPlan,
  onViewChange,
  onOpenConflicts,
  onOpenMissing,
  onOpenImport,
}: SynthesisWorkspaceBarProps) {
  /** 在两页间移动键盘焦点。@param event 标签按键。@param index 当前标签索引。@returns 无返回值。 */
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    /** next 保留左右循环与首末键语义。 */
    let next = 1 - index;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = SYNTHESIS_VIEWS.length - 1;
    else if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    onViewChange(SYNTHESIS_VIEWS[next].id);
    document.getElementById(`${tabId}-${SYNTHESIS_VIEWS[next].id}`)?.focus();
  }

  return (
    <div className="synthesis-workspace-bar">
      <div className="synthesis-tabs" role="tablist" aria-label="结界卡合成内容">
        {SYNTHESIS_VIEWS.map((entry, index) => (
          <Button
            key={entry.id}
            id={`${tabId}-${entry.id}`}
            variant="ghost"
            size="sm"
            role="tab"
            aria-selected={view === entry.id}
            aria-controls={`${tabId}-${entry.id}-panel`}
            tabIndex={view === entry.id ? 0 : -1}
            onClick={() => onViewChange(entry.id)}
            onKeyDown={(event) => handleTabKey(event, index)}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      {hasRole && view === 'game' && (
        <div className="synthesis-workspace-actions">
          {hasOptimization && orderConflictCount > 0 && (
            <Button
              size="sm"
              variant="secondary"
              className="synthesis-conflict-trigger"
              onClick={onOpenConflicts}
            >
              <span>顺序冲突</span>
              <Badge tone="danger">{orderConflictCount}</Badge>
            </Button>
          )}
          {hasOptimization &&
            (missingCount > 0 ? (
              <Button
                size="sm"
                variant="secondary"
                className="synthesis-missing-trigger"
                data-has-missing="true"
                onClick={onOpenMissing}
              >
                <span>缺失方案</span>
                <Badge tone="warning">{missingCount}</Badge>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                className="synthesis-missing-trigger"
                disabled
                title={hasPlan ? '现有方案已覆盖本批配方。' : '当前库存没有可排的配方。'}
              >
                {hasPlan ? '方案已齐全' : '无缺失方案'}
              </Button>
            ))}
          <Button size="sm" variant="primary" onClick={onOpenImport}>
            导入方案码
          </Button>
        </div>
      )}
    </div>
  );
}
