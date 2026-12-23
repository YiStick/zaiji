/** @file 区块与卡片标题原语 SectionHeader，显式分离标题语义层级与视觉角色。 */
import { useId, type ReactNode } from "react";

/** SectionHeader 组件属性。 */
export interface SectionHeaderProps {
  /** 供外层 aria-labelledby 引用的稳定标识；省略时自动生成。 */
  readonly id?: string;
  /** 分区或卡片主标题。 */
  readonly title: ReactNode;
  /** 可选局部用途或限制说明。 */
  readonly description?: ReactNode;
  /** 可选前置分类眉标。 */
  readonly eyebrow?: ReactNode;
  /** 右侧操作、状态或开关插槽。 */
  readonly actions?: ReactNode;
  /** 标题 HTML 语义层级（h2 或 h3），默认 2。 */
  readonly level?: 2 | 3;
  /** 视觉角色尺寸（'section' 或 'card'），默认 'section'。 */
  readonly size?: "section" | "card";
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染统一的区块/卡片头部排版原语，确保语义层级与视觉字阶解耦。
 * @param props 标题、说明、眉标、操作插槽及尺寸层级。
 * @returns header 区块标题节点。
 */
export function SectionHeader({
  id,
  title,
  description,
  eyebrow,
  actions,
  level = 2,
  size = "section",
  className,
}: SectionHeaderProps) {
  const generatedId = useId();
  const Heading = level === 3 ? "h3" : "h2";

  return (
    <header
      data-size={size}
      className={
        className ? `z-section-header ${className}` : "z-section-header"
      }
    >
      <div className="z-section-header-copy">
        {eyebrow && <p className="z-section-eyebrow">{eyebrow}</p>}
        <Heading id={id ?? generatedId} className="z-section-title">
          {title}
        </Heading>
        {description && <p className="z-section-description">{description}</p>}
      </div>
      {actions && <div className="z-section-header-actions">{actions}</div>}
    </header>
  );
}
