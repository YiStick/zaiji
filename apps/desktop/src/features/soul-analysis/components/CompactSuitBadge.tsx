/** @file 紧凑御魂图标与套装名称徽章公共组件，统一 20/24/26px 图标尺寸与文字截断布局。 */
import { memo, useMemo } from 'react';
import { SoulIcon } from '../../souls/display';
import { soulDisplayIdentity } from '../../souls/souls';
import '../styles/soul-analysis-suit-badge.css';

/** 紧凑御魂徽章的图标尺寸档位：xs=20px、sm=24px、md=26px。 */
export type CompactSuitBadgeSize = 'xs' | 'sm' | 'md';

/** 紧凑御魂图标 + 套装名徽章入参。 */
export interface CompactSuitBadgeProps {
  /** 御魂套装编号（可空，例如散件或未知项仅渲染文字）。 */
  readonly suitId: string | null | undefined;
  /** 用于解析图标与无障碍 alt 的套装规范名称。 */
  readonly suitName: string;
  /** 实际展示的文案，缺省时复用 `suitName`。 */
  readonly label?: string;
  /** 图标尺寸档位（默认 `sm` = 24px）。 */
  readonly size?: CompactSuitBadgeSize;
  /** 是否使用 `<strong>` 粗体渲染文字标签。 */
  readonly bold?: boolean;
  /** 附加外层容器类名。 */
  readonly className?: string;
  /** 附加文字标签类名。 */
  readonly labelClassName?: string;
}

/**
 * 渲染紧凑单行御魂图标与套装名徽章，消除一速、PVE 与雷达模块重复解析 `soulDisplayIdentity`。
 * @param props 套装编号、名称、图标尺寸及可选样式类名。
 * @returns 紧凑徽章行内元素。
 */
export const CompactSuitBadge = memo(function CompactSuitBadge({
  suitId,
  suitName,
  label,
  size = 'sm',
  bold = false,
  className,
  labelClassName,
}: CompactSuitBadgeProps) {
  const identity = useMemo(
    () => (suitId ? soulDisplayIdentity({ suitId, name: suitName }) : null),
    [suitId, suitName],
  );
  const displayLabel = label ?? suitName;
  const wrapClass = className
    ? `sa-suit-badge sa-suit-badge--${size} ${className}`
    : `sa-suit-badge sa-suit-badge--${size}`;
  const textClass = labelClassName
    ? `sa-suit-badge-label ${labelClassName}`
    : 'sa-suit-badge-label';

  return (
    <span className={wrapClass}>
      {identity && <SoulIcon name={identity.name} src={identity.soulIcon} />}
      {bold ? (
        <strong className={textClass}>{displayLabel}</strong>
      ) : (
        <span className={textClass}>{displayLabel}</span>
      )}
    </span>
  );
});
