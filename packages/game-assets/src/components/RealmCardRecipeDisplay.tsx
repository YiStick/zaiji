/** @file 纯展示的结界卡三槽配方组件 RealmCardRecipeDisplay，支持紧凑条与三列详情密度。 */
import { Collapse } from "@zaiji/ui";
import { RealmCardIcon } from "./RealmCardIcon.tsx";
import { resolveRealmCardIcon } from "./realm-card-slot-helpers.ts";

/** 单个配方槽位的纯展示数据结构。 */
export interface RealmCardRecipeSlotData {
  /** 槽位要求的星级（1–6）。 */
  readonly star: number;
  /** 槽位角色；底卡以柔和主题边框和角标突出。 */
  readonly role?: "base" | "fodder" | "upgrade";
  /** 槽位名称，省略时默认按序号生成「槽位 N」。 */
  readonly label?: string;
  /** 优先展示的代表卡名称（最多取前 3 张有效原图）。 */
  readonly previewNames: readonly string[];
  /** 允许勾选的全部卡种名称，供折叠清单和可选数量展示。 */
  readonly candidateNames: readonly string[];
  /** 可选自定义副文案；省略时按候选卡数量自动生成。 */
  readonly caption?: string;
}

/** RealmCardRecipeDisplay 组件属性。 */
export interface RealmCardRecipeDisplayProps {
  /** 三个材料槽的顺序数据。 */
  readonly slots: readonly RealmCardRecipeSlotData[];
  /** 配方列表的可访问名称。 */
  readonly label: string;
  /** compact 用于步骤列表和缺失方案表，detailed 用于游戏内方案详情。 */
  readonly variant?: "compact" | "detailed";
  /** 是否在下方自带「查看全部勾选卡种」折叠入口。 */
  readonly showDetailsToggle?: boolean;
  /** 附加到外层容器的样式类。 */
  readonly className?: string;
}

/** 单个槽位最多展示的代表卡原图张数。 */
const MAX_PREVIEW_ICONS = 3;

/**
 * 解析槽位底部说明文字。
 * @param slot 当前槽位数据。
 * @returns 单卡名、可选种数或未勾选提示。
 */
function formatSlotCaption(slot: RealmCardRecipeSlotData): string {
  if (slot.caption !== undefined) return slot.caption;
  if (slot.candidateNames.length === 0) return "未勾选卡种";
  if (slot.candidateNames.length === 1) return slot.candidateNames[0];
  return `${slot.candidateNames.length} 种可选`;
}

/**
 * 渲染纯展示结界卡三槽配方，保持既有 RealmCardRecipeSlots 交互台 100% 兼容。
 * @param props 槽位数据、密度变体及折叠全名单配置。
 * @returns 带原版图标、星级与可选折叠清单的配方展示区。
 */
export function RealmCardRecipeDisplay({
  slots,
  label,
  variant = "compact",
  showDetailsToggle,
  className = "",
}: RealmCardRecipeDisplayProps) {
  const shouldShowDetails =
    (showDetailsToggle ?? variant === "detailed") &&
    slots.some((slot) => slot.candidateNames.length > 1);
  const iconSize = variant === "detailed" ? "lg" : "md";

  return (
    <div className={`rc-recipe-slots ${className}`.trim()}>
      <ol className="rc-slot-list" data-variant={variant} aria-label={label}>
        {slots.map((slot, index) => {
          const slotLabel = slot.label ?? `槽位 ${index + 1}`;
          const isBase = slot.role === "base";
          const icons = [...new Set(slot.previewNames)]
            .filter((name) =>
              Boolean(resolveRealmCardIcon(name, undefined, slot.star)),
            )
            .slice(0, MAX_PREVIEW_ICONS);
          const caption = formatSlotCaption(slot);
          return (
            <li
              key={`${slotLabel}-${slot.star}-${index}`}
              className="rc-slot-item"
            >
              {variant === "compact" && index > 0 && (
                <span className="rc-slot-plus" aria-hidden="true">
                  +
                </span>
              )}
              <div className="rc-slot-card" data-base={isBase}>
                {variant === "detailed" ? (
                  <>
                    <div className="rc-slot-heading">
                      <span>
                        {slotLabel}
                        {isBase ? " · 底卡" : ""}
                      </span>
                      <strong className="rc-slot-star">{slot.star} 星</strong>
                    </div>
                    {icons.length > 0 && (
                      <div className="rc-slot-icons" aria-hidden="true">
                        {icons.map((name) => (
                          <RealmCardIcon
                            key={name}
                            name={name}
                            star={slot.star}
                            size={iconSize}
                            title={name}
                          />
                        ))}
                      </div>
                    )}
                    <p className="rc-slot-caption">{caption}</p>
                  </>
                ) : (
                  <>
                    {icons.length > 0 && (
                      <div className="rc-slot-icons" aria-hidden="true">
                        {icons.map((name) => (
                          <RealmCardIcon
                            key={name}
                            name={name}
                            star={slot.star}
                            size={iconSize}
                            title={name}
                          />
                        ))}
                      </div>
                    )}
                    <div className="rc-slot-copy">
                      <div className="rc-slot-top">
                        <strong className="rc-slot-star">{slot.star} 星</strong>
                        {isBase && (
                          <span className="rc-slot-base-tag">底卡</span>
                        )}
                      </div>
                      <p className="rc-slot-caption">{caption}</p>
                    </div>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {shouldShowDetails && (
        <div className="rc-slot-options">
          <Collapse title="查看全部勾选卡种">
            <dl className="rc-slot-options-list">
              {slots.map((slot, index) => {
                const title = slot.label ?? `槽位 ${index + 1}`;
                return (
                  <div key={`${title}-${index}`}>
                    <dt>
                      {title}（{slot.star} 星）
                    </dt>
                    <dd>{slot.candidateNames.join("、") || "未勾选卡种"}</dd>
                  </div>
                );
              })}
            </dl>
          </Collapse>
        </div>
      )}
    </div>
  );
}
