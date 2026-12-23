/** @file 御魂掉落一周日期选择条 SoulDropWeekStrip，免疫按钮单行裁剪并支持高对比选中态。 */
import type { ReactNode } from "react";
import { Badge, Button, Card, SectionHeader } from "@zaiji/ui";
import { FENGMO_CATALOG } from "../catalog/domain-metadata.ts";

/** 星期序号（1=周一 … 7=周日）。 */
export type SoulDropWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** 单日御魂掉落与自然日卡片数据项。 */
export interface SoulDropDaySchedule {
  /** 星期序号（1=周一 … 7=周日）。 */
  readonly weekday: SoulDropWeekday;
  /** 星期展示标签（如“周一”）。 */
  readonly dayLabel: string;
  /** 可选唯一日期键（如 “2026-12-07”），用于选中匹配与 time[dateTime]。 */
  readonly dateKey?: string;
  /** 可选日期展示文案（如 “12月7日”）。 */
  readonly dateLabel?: string;
  /** 是否为当前自然日（为 true 时展示高对比“今天”徽标并标记 aria-current="date"）。 */
  readonly isToday?: boolean;
  /** 可选当日掉落御魂套装列表（日期选择模式下可省略）。 */
  readonly suits?: readonly string[];
}

/** SoulDropWeekStrip 组件属性。 */
export interface SoulDropWeekStripProps {
  /** 周一至周日（或子集）御魂掉落与日期列表。 */
  readonly days: readonly SoulDropDaySchedule[];
  /** 当前高亮星期（1-7，向后兼容旧版用法；传入 selectedKey 时以 selectedKey 为准）。 */
  readonly activeWeekday?: number;
  /** 当前选中键（匹配 dateKey 或 weekday）；传 null 表示整周概览无单日选中。 */
  readonly selectedKey?: string | number | null;
  /** 点击某一天卡片时的回调。 */
  readonly onSelectDay?: (day: SoulDropDaySchedule) => void;
  /** 可选标题区主标题（如“御魂掉落”）。 */
  readonly title?: string;
  /** 可选标题区副说明。 */
  readonly description?: string;
  /** 可选标题区右侧操作槽位（如“整周概览”按钮）。 */
  readonly actions?: ReactNode;
  /** 标题区稳定 DOM ID，便于外层 section aria-labelledby 关联。 */
  readonly headingId?: string;
  /** 日期组无障碍名称，默认“选择星期”。 */
  readonly ariaLabel?: string;
  /** 是否展示底部极·逢魔 7 词条提示，默认 true。 */
  readonly showExtremeTraits?: boolean;
  /** 是否省略外层 Card 包裹以嵌入页面主面板（防卡片套娃），默认 false。 */
  readonly bare?: boolean;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染支持一周 7 天多行卡片、高对比“今天”徽标与选中态的御魂掉落日期条。
 * @param props 日期列表、选中状态、回调与可选标题/词条配置。
 * @returns 日期条组件节点。
 */
export function SoulDropWeekStrip({
  days,
  activeWeekday,
  selectedKey,
  onSelectDay,
  title,
  description,
  actions,
  headingId,
  ariaLabel = "选择星期",
  showExtremeTraits = true,
  bare = false,
  className,
}: SoulDropWeekStripProps) {
  const isFullWeek = days.length === 7;
  const stripClass = className
    ? `z-soul-week-strip ${className}`
    : "z-soul-week-strip";

  const content = (
    <>
      {title && (
        <SectionHeader
          id={headingId}
          title={title}
          description={description}
          actions={actions}
          size="section"
        />
      )}
      <div
        className="z-soul-week-grid"
        data-full-week={isFullWeek ? "true" : undefined}
        role="group"
        aria-label={ariaLabel}
      >
        {days.map((day) => {
          const isSelected =
            selectedKey !== undefined
              ? selectedKey !== null &&
                (day.dateKey === selectedKey || day.weekday === selectedKey)
              : activeWeekday !== undefined && day.weekday === activeWeekday;
          const isToday = Boolean(day.isToday);
          const itemKey = day.dateKey ?? day.weekday;

          return (
            <Button
              key={itemKey}
              variant="ghost"
              active={isSelected}
              data-selected={isSelected ? "true" : undefined}
              aria-current={isToday ? "date" : undefined}
              className="z-soul-week-day"
              onClick={() => onSelectDay?.(day)}
            >
              <span className="z-soul-week-head">
                <span className="z-soul-week-label">{day.dayLabel}</span>
                {isToday && <span className="z-soul-week-today">今天</span>}
              </span>
              {day.dateLabel &&
                (day.dateKey ? (
                  <time className="z-soul-week-date" dateTime={day.dateKey}>
                    {day.dateLabel}
                  </time>
                ) : (
                  <span className="z-soul-week-date">{day.dateLabel}</span>
                ))}
              {day.suits && day.suits.length > 0 && (
                <span className="z-soul-week-suits">
                  {day.suits.join(" · ")}
                </span>
              )}
            </Button>
          );
        })}
      </div>
      {showExtremeTraits && (
        <div className="z-soul-week-traits">
          {FENGMO_CATALOG.extremeTraits.map((trait) => (
            <Badge key={trait.id} tone="neutral">
              极·{trait.name}
            </Badge>
          ))}
        </div>
      )}
    </>
  );

  if (bare) {
    return <div className={stripClass}>{content}</div>;
  }

  return <Card className={stripClass}>{content}</Card>;
}
