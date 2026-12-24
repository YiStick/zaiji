/** @file 资产总览式神横卡 ShikigamiRosterCard：组合 @zaiji/ui Card，左头像角标数量、右名称与技能等级胶囊。 */
import { Card } from "@zaiji/ui";
import { ShikigamiAvatar } from "./ShikigamiAvatar.tsx";

/** ShikigamiRosterCard 组件属性。 */
export interface ShikigamiRosterCardProps {
  /** 式神类型编号。 */
  readonly heroId: string;
  /** 式神标准名称。 */
  readonly name: string;
  /** 当前持有只数。 */
  readonly count: number;
  /** 式神头像逻辑地址，缺失时由 ShikigamiAvatar 展示占位。 */
  readonly avatarSrc?: string | null;
  /** 代表实例的技能等级数组（如 [5, 5, 5]），缺失时回退 skillText。 */
  readonly skillLevels?: readonly number[] | null;
  /** 是否按满技能高亮展示技能胶囊。 */
  readonly skillsMaxed?: boolean;
  /** 无技能数组时的诚实文本说明（如「技能未读取」或「无技能」）。 */
  readonly skillText?: string | null;
  /** 可选点击事件。 */
  readonly onClick?: () => void;
}

/**
 * 格式化式神卡片底部技能文本。
 * @param skillLevels 技能等级列表。
 * @param skillText 无技能列表时的诚实兜底文本。
 * @returns 可展示的技能胶囊文本。
 */
function formatSkillPillText(
  skillLevels: readonly number[] | null | undefined,
  skillText: string | null | undefined,
): string {
  if (Array.isArray(skillLevels) && skillLevels.length > 0) {
    return skillLevels.join("/");
  }
  return skillText ?? "技能未读取";
}

/**
 * 渲染游戏资产式神总览横卡：复用 @zaiji/ui Card 承载三套风格皮肤，头像叠加持有角标，右侧展示名称与技能胶囊。
 * @param props 式神编号、名称、数量、头像与技能信息。
 * @returns 式神总览卡片节点。
 */
export function ShikigamiRosterCard({
  heroId,
  name,
  count,
  avatarSrc,
  skillLevels,
  skillsMaxed,
  skillText,
  onClick,
}: ShikigamiRosterCardProps) {
  const pillText = formatSkillPillText(skillLevels, skillText);
  const isMaxed =
    skillsMaxed ??
    (Array.isArray(skillLevels) &&
      skillLevels.length > 0 &&
      skillLevels.every((lv) => lv >= 5));

  return (
    <Card
      interactive={Boolean(onClick)}
      onClick={onClick}
      className="z-shiki-roster-card"
      data-hero-id={heroId}
    >
      <div className="z-shiki-roster-avatar-wrap">
        <ShikigamiAvatar
          src={avatarSrc}
          name={name}
          className="z-shiki-roster-avatar"
        />
        <span
          className="z-shiki-roster-count z-num"
          aria-label={`持有 ${count} 只`}
        >
          ×{count}
        </span>
      </div>
      <div className="z-shiki-roster-body">
        <div className="z-shiki-roster-name" title={name}>
          {name}
        </div>
        <span
          className="z-shiki-roster-skill z-num"
          data-maxed={isMaxed ? "true" : "false"}
        >
          {pillText}
        </span>
      </div>
    </Card>
  );
}
