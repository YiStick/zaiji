/** @file 通用技能列表：消费 @zaiji/ui Popover(hover/tooltip) 与 Button，零裸 createPortal。 */
import { Button, Popover } from "@zaiji/ui";
import { GameAssetImg } from "./GameAssetImageContext.tsx";
import { SkillTooltip } from "./SkillTooltip.tsx";
import {
  resolveSkillAriaLabel,
  type SkillDisplayItem,
} from "./skill-display-helpers.ts";

/** SkillList 组件属性。 */
export interface SkillListProps {
  /** 已关联资料的技能记录列表。 */
  readonly skills?: readonly SkillDisplayItem[] | null;
  /** 没有技能数据时的提示，默认「无技能记录」。 */
  readonly emptyLabel?: string;
  /** 外层附加样式类名。 */
  readonly className?: string;
}

/**
 * 渲染可交互的式神技能图标列表，悬停或聚焦时通过 @zaiji/ui Popover(tooltip) 展示详情。
 * @param props 技能记录、空状态文本与附加类名。
 * @returns 技能列表节点或空状态文案。
 */
export function SkillList({
  skills,
  emptyLabel = "无技能记录",
  className,
}: SkillListProps) {
  if (!skills?.length) return emptyLabel;

  return (
    <div className={className ? `skill-list ${className}` : "skill-list"}>
      {skills.map((skill) => {
        const name = skill.detail?.name || skill.name || `技能 ${skill.id}`;
        const ariaLabel = resolveSkillAriaLabel(skill, name);

        return (
          <Popover
            key={skill.id}
            triggerMode="hover"
            role="tooltip"
            placement="bottom-start"
            maxWidth={380}
            maxHeight={480}
            padding="none"
            className="skill-tooltip"
            trigger={
              <Button
                variant="ghost"
                size="xs"
                className="skill-item"
                aria-label={ariaLabel}
              >
                <span className="skill-icon">
                  {skill.detail?.icon ? (
                    <GameAssetImg src={skill.detail.icon} alt="" />
                  ) : (
                    <span aria-hidden="true">符</span>
                  )}
                  {Boolean(skill.level) && !skill.noLevel && (
                    <b className="skill-level">{skill.level}</b>
                  )}
                </span>
                <span className="skill-name">{name}</span>
              </Button>
            }
            content={<SkillTooltip skill={skill} />}
          />
        );
      })}
    </div>
  );
}
