/** @file 计算结果摘要胶囊 CalculationResultPill：用于弹框关闭后在顶栏保留上次最优结果与快捷重开入口。 */
import { memo } from "react";
import { Button } from "@zaiji/ui";
import "../styles/soul-workbench-controls.css";

/** CalculationResultPill 组件属性。 */
export interface CalculationResultPillProps {
  /** 结果对象标识（例如式神名或整队阵容名）。 */
  readonly label: string;
  /** 可选核心指标摘要（例如「伤害输出 28,412」或「零冲突 12 件」）。 */
  readonly metricText?: string;
  /** 背后条件是否已较上次计算发生变动。 */
  readonly stale?: boolean;
  /** 变更标记文案，默认「条件已变更」。 */
  readonly staleLabel?: string;
  /** 是否正处于后台计算中。 */
  readonly busy?: boolean;
  /** 计算中标记文案，默认「计算中…」。 */
  readonly busyLabel?: string;
  /** 展开结果弹框按钮文案（如「查看上次结果」或「查看整队结果」）。 */
  readonly actionLabel: string;
  /** 点击打开结果弹框回调。 */
  readonly onOpen: () => void;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染紧凑的计算结果摘要胶囊，便于玩家关闭结果弹框微调条件时仍能对照上轮最优值。
 * @param props 摘要对象、指标文案、变更/计算中态与重开弹框回调。
 * @returns 顶栏结果参照胶囊。
 */
export const CalculationResultPill = memo(function CalculationResultPill({
  label,
  metricText,
  stale = false,
  staleLabel = "条件已变更",
  busy = false,
  busyLabel = "计算中…",
  actionLabel,
  onOpen,
  className = "",
}: CalculationResultPillProps) {
  const rootClass = className ? `crp-bar ${className}` : "crp-bar";

  return (
    <div className={rootClass} role="status" aria-live="polite">
      <div className="crp-meta">
        <span className="crp-label" title={label}>
          {label}
        </span>
        {metricText && <strong className="crp-metric">{metricText}</strong>}
        {busy && <span className="crp-badge crp-badge--busy">{busyLabel}</span>}
        {!busy && stale && (
          <span className="crp-badge crp-badge--stale">{staleLabel}</span>
        )}
      </div>
      <Button size="xs" variant="secondary" onClick={onOpen}>
        {actionLabel}
      </Button>
    </div>
  );
});
