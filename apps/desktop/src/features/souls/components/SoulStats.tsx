/** @file 展示御魂主、副及首领固定属性；只有副属性展示可核实的强化次数。 */
import { getSoulEnhancementCounts } from '../soul-enhancements';
import { formatSoulAttrs } from '../souls';
import { useNumberFormat } from '../../../shared/hooks/useNumberFormat';

/** 属性展示的输入和显示设置。 */
interface SoulStatsProps {
  /** 游戏读取的属性字典；缺失与已读取空字典分别展示。 */
  attrs?: Record<string, unknown> | null;
  /** 是否为主属性；主属性不展示副属性强化次数。 */
  main?: boolean;
  /** 明确属性类型，优先于兼容的 main 参数；固定属性不生成强化次数。 */
  variant?: 'main' | 'sub' | 'innate';
  /** 原始逐次记录；未读取或无法核实时不猜测强化次数。 */
  rolls?: unknown;
  /** 以行内文字标记已读取的次数，缺失时合并为副属性组的提示。 */
  inlineRolls?: boolean;
  /** 可选的显式精度，未提供时使用用户设置。 */
  digits?: number;
}

/**
 * 按游戏语义显示属性，强化次数使用调用方选择的标记样式。
 * @param props 属性、类型、强化记录、标记样式与精度。
 * @returns 属性列表，或区分未读取与已读取为空的提示。
 */
export function SoulStats({
  attrs,
  main = false,
  variant,
  rolls,
  inlineRolls = false,
  digits,
}: SoulStatsProps) {
  /** preference 与列表和计算结果保持同步，显式参数仅用于独立展示场景。 */
  const preference = useNumberFormat();
  /** kind 兼容原主属性调用；固定属性与主属性沿用同一主题强调，不冒充副属性。 */
  const kind = variant ?? (main ? 'main' : 'sub');
  if (!attrs || typeof attrs !== 'object') return <span>未读取</span>;
  /** entries 保留游戏返回的属性顺序，不按展示名称重排。 */
  const entries = Object.entries(attrs);
  if (!entries.length) return <span>无</span>;
  /** counts 是由原始记录核对的强化次数；主属性无需计算。 */
  const counts = kind === 'sub' ? getSoulEnhancementCounts(attrs, rolls) : null;
  /** unknownRollsHint 让未读次数在紧凑视图中保留一条提示。 */
  const unknownRollsHint =
    inlineRolls && kind === 'sub' && counts === null ? '强化次数未读取' : undefined;
  return (
    <div
      className={`soul-stats ${kind !== 'sub' ? 'soul-stats-main' : ''}`}
      data-stat-kind={kind}
      role={unknownRollsHint ? 'group' : undefined}
      aria-label={unknownRollsHint}
      title={unknownRollsHint}
    >
      {entries.map(([key, value]) => {
        /** key 为游戏属性字段，value 为原始值；text 为格式化文字。 */
        const text = formatSoulAttrs({ [key]: value }, digits ?? preference.digits);
        /** separator 分隔属性名与数值；未知格式保留完整文字。 */
        const separator = text.lastIndexOf(' ');
        /** count 区分真实的零次和未读取，rollLabel 说明标记的含义。 */
        const count = counts?.[key];
        const rollLabel = count === undefined ? '强化次数未读取' : `强化 ${count} 次`;
        return (
          <div className="soul-stat" key={key}>
            <span className="soul-stat-value">
              <span>{separator < 0 ? text : text.slice(0, separator)}</span>
              {separator >= 0 && <span>{text.slice(separator + 1)}</span>}
            </span>
            {kind === 'sub' && !inlineRolls && (
              <span
                className={`soul-roll-count${(count ?? 0) > 0 ? ' enhanced' : ''}`}
                title={rollLabel}
                aria-label={rollLabel}
              >
                {count === undefined ? '—' : `+${count}`}
              </span>
            )}
            {inlineRolls && count !== undefined && (
              <span className="soul-roll-text" title={rollLabel} aria-label={rollLabel}>
                {count} 次
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
