/** @file 统一单式神计算结果宽弹框：承载实时计算进度、Top 20 交互详览、9 项排序与 1×6 御魂明细。 */
import { Button } from '@zaiji/ui';
import type { CachedCalculation } from '../model/result-cache';
import { CalculatorDialog } from './CalculatorDialog';
import { WorkbenchResultPanel } from './WorkbenchResultPanel';

/** 单式神统一结果弹框属性。 */
interface ResultDialogProps {
  /** 是否正在搜索、实时进度与取消操作。 */
  readonly busy: boolean;
  readonly progress: { visited: number; checked: number } | null;
  readonly onCancel: () => void;
  /** 最近一次已完成计算结果及变更/落盘状态。 */
  readonly value: CachedCalculation | null;
  readonly changed: boolean;
  readonly persisted: boolean;
  /** 当前选中候选下标与切换操作。 */
  readonly selectedIndex: number;
  readonly onSelectIndex: (index: number) => void;
  /** 关闭弹框返回修改条件。 */
  readonly onClose: () => void;
}

/** 展示单式神实时进度与前二十套交互式配装结果的统一宽弹框。 */
export function ResultDialog({
  busy,
  progress,
  onCancel,
  value,
  changed,
  persisted,
  selectedIndex,
  onSelectIndex,
  onClose,
}: ResultDialogProps) {
  const description = value
    ? `${value.accountLabel} · ${value.heroLabel} · 计算时间：${new Date(value.computedAt).toLocaleString('zh-CN')}`
    : '正在按当前配置搜索御魂库存，完成后将直接展示前 20 套精确配装方案。';

  return (
    <CalculatorDialog
      title="御魂计算结果"
      description={description}
      wide
      onClose={onClose}
      footer={
        <Button size="sm" variant="secondary" onClick={onClose}>
          返回修改条件
        </Button>
      }
    >
      <WorkbenchResultPanel
        busy={busy}
        progress={progress}
        onCancel={onCancel}
        last={value}
        changed={changed}
        persisted={persisted}
        selectedIndex={selectedIndex}
        onSelectIndex={onSelectIndex}
      />
    </CalculatorDialog>
  );
}
