/** @file 技能详情浮层内容组件，展示技能等级、鬼火消耗、升级效果及关联状态说明。 */
import {
  getSkillUpgrades,
  getUpgradeStatus,
  resolveSkillMetaLevelText,
  type SkillDisplayItem,
} from "./skill-display-helpers.ts";

/** SkillTooltip 组件属性。 */
export interface SkillTooltipProps {
  /** 要展示的技能及参考资料。 */
  readonly skill: SkillDisplayItem;
  /** 附加样式类名。 */
  readonly className?: string;
}

/**
 * 渲染技能详情卡片正文（供 SkillList 挂载于 @zaiji/ui Popover tooltip 内，也可独立复用）。
 * @param props 技能记录与可选附加类名。
 * @returns 结构化技能说明内容节点。
 */
export function SkillTooltip({ skill, className }: SkillTooltipProps) {
  const detail = skill.detail;
  const levelData = detail?.levels?.find(
    (item) => item.level === (skill.level ?? 1),
  );
  const upgrades = getSkillUpgrades(skill);
  const effects = Object.entries(detail?.effects ?? {});
  const title = detail?.name || skill.name || `技能 ${skill.id}`;
  const metaLevel = resolveSkillMetaLevelText(skill);

  return (
    <div
      className={
        className ? `skill-tooltip-body ${className}` : "skill-tooltip-body"
      }
    >
      <strong>{title}</strong>
      <div className="skill-tooltip-meta">
        {detail?.type || "技能"} · {metaLevel}
        {levelData?.cost != null ? ` · 鬼火 ${levelData.cost}` : ""}
      </div>
      {skill.targets && <p>可联结形态：{skill.targets}</p>}
      {detail?.baseDescription && (
        <small>基础效果 · 等级变化见下方升级说明</small>
      )}
      <p>
        {detail?.baseDescription ||
          levelData?.description ||
          "暂无当前等级的技能说明。"}
      </p>
      {detail?.descriptionNote && <small>{detail.descriptionNote}</small>}
      {upgrades.length > 0 && (
        <div className="skill-upgrades">
          {(skill.unowned || skill.level == null) && (
            <small>各等级升级效果参考</small>
          )}
          {upgrades.map((item) => {
            const status = getUpgradeStatus(skill, item.level);
            return (
              <div
                key={item.level}
                className="skill-upgrade-row"
                data-status={status}
              >
                Lv.{item.level} {item.upgrade}
                <span className="skill-upgrade-status">（{status}）</span>
              </div>
            );
          })}
        </div>
      )}
      {effects.length > 0 && (
        <small>关联状态与技能参考，升级条件分别列出</small>
      )}
      {effects.map(([key, effect]) => (
        <p key={key}>
          <b>{effect.name}：</b>
          {effect.description}
          {Object.entries(effect.upgrades ?? {}).map(([level, upgrade]) => (
            <span key={level}>
              <br />
              Lv.{level} {upgrade}（关联技能升级参考）
            </span>
          ))}
        </p>
      ))}
      {detail?.iconNote && <small>{detail.iconNote}</small>}
      {!detail?.icon && <small>技能图标资料暂缺</small>}
    </div>
  );
}
