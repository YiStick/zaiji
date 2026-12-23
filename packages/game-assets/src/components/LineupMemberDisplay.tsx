/** @file 阵容通用展示组件：LineupAvatar、LineupMemberCard、LineupMemberGrid 与 LineupMemberSummary。 */
import type { ReactNode } from "react";
import { ShikigamiAvatar } from "./ShikigamiAvatar.tsx";

/** 阴阳师原始立绘采用上半身取景，式神保持图鉴头像。 */
export type LineupAvatarKind = "shikigami" | "onmyoji";

/** 摘要成员项最小展示数据结构。 */
export interface LineupSummaryMember {
  /** 同名成员仍按独立位置区分。 */
  readonly id: string;
  /** 成员可读名称。 */
  readonly name: string;
  /** 可选头像地址。 */
  readonly avatar?: string | null;
  /** 素材取景类型，缺省为式神头像。 */
  readonly avatarKind?: LineupAvatarKind;
  /** 无指定成员时的可见占位文案。 */
  readonly placeholder?: string;
}

/** LineupAvatar 组件属性。 */
export interface LineupAvatarProps {
  /** 原始素材地址。 */
  readonly src?: string | null;
  /** 成员名称。 */
  readonly name: string;
  /** 素材取景方式，缺省为式神图鉴头像。 */
  readonly kind?: LineupAvatarKind;
  /** 无指定成员时的可见占位文案，默认 '?'。 */
  readonly placeholder?: string;
  /** 调用方附加样式类名。 */
  readonly className?: string;
}

/**
 * 显示阵容成员圆形头像或明确占位，区分式神与阴阳师取景方式。
 * @param props 地址、名称、素材类型与占位。
 * @returns 圆形头像容器节点。
 */
export function LineupAvatar({
  src,
  name,
  kind = "shikigami",
  placeholder = "?",
  className = "",
}: LineupAvatarProps) {
  return (
    <span
      className={`lineup-portrait lineup-portrait--${kind} ${className}`.trim()}
    >
      {src ? (
        <ShikigamiAvatar
          src={src}
          name={name}
          className="lineup-avatar-image"
        />
      ) : (
        <span
          className="lineup-avatar-placeholder"
          role="img"
          aria-label={name}
        >
          {placeholder}
        </span>
      )}
    </span>
  );
}

/** LineupMemberCard 组件属性。 */
export interface LineupMemberCardProps {
  /** 成员名称。 */
  readonly name: string;
  /** 头像地址，缺失时使用共享占位。 */
  readonly avatar?: string | null;
  /** 头像取景方式。 */
  readonly avatarKind?: LineupAvatarKind;
  /** 无头像时的占位文字。 */
  readonly placeholder?: string;
  /** 展示密度：推荐一图流用 compact，预设保持 standard。 */
  readonly density?: "standard" | "compact";
  /** 成员名称标题层级（h3 或 h4）。 */
  readonly level?: 3 | 4;
  /** 行动策略或角色身份插槽。 */
  readonly action?: ReactNode;
  /** 技能展示插槽。 */
  readonly skills?: ReactNode;
  /** 御魂配装展示插槽。 */
  readonly loadout?: ReactNode;
  /** 速度与顺序展示插槽。 */
  readonly speed?: ReactNode;
  /** 附加样式类名。 */
  readonly className?: string;
}

/**
 * 渲染无账号依赖的阵容成员卡，供阵容推荐及队伍预设共用。
 * @param props 名称、头像、密度及业务插槽。
 * @returns 具有统一文字层级的成员卡片。
 */
export function LineupMemberCard({
  name,
  avatar,
  avatarKind,
  placeholder,
  density = "standard",
  level = 3,
  action,
  skills,
  loadout,
  speed,
  className,
}: LineupMemberCardProps) {
  const Heading = level === 4 ? "h4" : "h3";
  return (
    <article
      className={
        className ? `lineup-member-card ${className}` : "lineup-member-card"
      }
      aria-label={name}
      data-density={density}
    >
      {action && <div className="lineup-member-action">{action}</div>}
      <LineupAvatar
        src={avatar}
        name={name}
        kind={avatarKind}
        placeholder={placeholder}
        className="lineup-member-avatar"
      />
      <Heading className="lineup-member-name">{name}</Heading>
      {skills && <div className="lineup-member-skills">{skills}</div>}
      {loadout && <div className="lineup-member-loadout">{loadout}</div>}
      {speed && <div className="lineup-member-speed">{speed}</div>}
    </article>
  );
}

/** LineupMemberGrid 组件属性。 */
export interface LineupMemberGridProps {
  /** 成员卡片列表节点。 */
  readonly children: ReactNode;
  /** 无障碍分组名称。 */
  readonly label: string;
  /** 宽容器目标列数（5 或 6），默认 6。 */
  readonly columns?: 5 | 6;
  /** 展示密度，默认 standard。 */
  readonly density?: "standard" | "compact";
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/**
 * 渲染容器响应式的阵容成员网格，窄窗口自动减列避免溢出。
 * @param props 子成员卡、无障碍标签与目标列数。
 * @returns 成员网格分组容器。
 */
export function LineupMemberGrid({
  children,
  label,
  columns = 6,
  density = "standard",
  className,
}: LineupMemberGridProps) {
  return (
    <div
      className={
        className ? `lineup-member-layout ${className}` : "lineup-member-layout"
      }
      role="group"
      aria-label={label}
    >
      <div
        className="lineup-member-grid"
        data-columns={columns}
        data-density={density}
      >
        {children}
      </div>
    </div>
  );
}

/** LineupMemberSummary 组件属性。 */
export interface LineupMemberSummaryProps {
  /** 保留顺序的成员摘要列表。 */
  readonly members: readonly LineupSummaryMember[];
  /** 分组可访问名称，默认「阵容成员」。 */
  readonly label?: string;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/**
 * 渲染阵容详情中的紧凑成员摘要，与成员卡复用相同头像和占位规则。
 * @param props 成员列表与分组名称。
 * @returns 自动换行的成员摘要容器。
 */
export function LineupMemberSummary({
  members,
  label = "阵容成员",
  className,
}: LineupMemberSummaryProps) {
  return (
    <div
      className={
        className
          ? `lineup-summary-layout ${className}`
          : "lineup-summary-layout"
      }
      role="group"
      aria-label={label}
    >
      <div className="lineup-member-summary">
        {members.map((member) => (
          <div key={member.id} className="lineup-summary-member">
            <LineupAvatar
              src={member.avatar}
              name={member.name}
              kind={member.avatarKind}
              placeholder={member.placeholder}
            />
            <span>{member.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
