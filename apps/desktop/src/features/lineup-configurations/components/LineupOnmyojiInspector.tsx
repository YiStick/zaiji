/** @file 阴阳师/英杰与契灵槽位精细检查器，行动锁严格对齐携带技能且不显示无效的锁四。 */
import { memo } from 'react';
import { Button, Textarea } from '@zaiji/ui';
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import { resolveOnmyojiSkillLocks } from '../model/lineup-skill-meta';
import type { OnmyojiSlotConfig } from '../model/lineup-types';
import { formatAiSkillLabel } from '../utils/lineup-display';
import { ROLE_SKILL_PRESETS } from '../utils/lineup-display-data';
import { LineupOnmyojiHunlingFields } from './LineupOnmyojiHunlingFields';

/** 阴阳师检查器入参（当前配置、状态更新器与契灵选择器触发器）。 */
interface LineupOnmyojiInspectorProps {
  readonly onmyoji: OnmyojiSlotConfig;
  readonly onChange: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  readonly onPickHunling: () => void;
}
/** 全部六位阴阳师与英杰列表。 */
const ALL_ROLES = [...roleCatalog.entries()].map(([id, entry]) => ({
  id: Number(id),
  name: entry.name,
}));

/**
 * 渲染阴阳师/英杰技能锁、契灵与术印配置表单。
 * @param props 阴阳师状态及回调。
 * @returns 检查器表单内容。
 */
export const LineupOnmyojiInspector = memo(function LineupOnmyojiInspector({
  onmyoji,
  onChange,
  onPickHunling,
}: LineupOnmyojiInspectorProps) {
  const skills = ROLE_SKILL_PRESETS[onmyoji.roleId] ?? ROLE_SKILL_PRESETS[10];
  const equippedSkills = onmyoji.skillIds
    .map((id) => skills.find((item) => item.id === id))
    .filter((item): item is { readonly id: number; readonly name: string } => Boolean(item));
  const lockOptions = resolveOnmyojiSkillLocks(equippedSkills);
  const isValidLock = lockOptions.some((opt) => opt.value === onmyoji.aiSkill);

  /** 切换角色并默认选中前两项技能，若原行动锁非法则复位为妖术。 */
  function selectRole(roleId: number): void {
    const nextSkills = (ROLE_SKILL_PRESETS[roleId] ?? []).slice(0, 2).map((item) => item.id);
    onChange((prev) => ({
      ...prev,
      roleId,
      skillIds: nextSkills,
      aiSkill: prev.aiSkill === 's4' ? 'auto' : prev.aiSkill,
    }));
  }

  const toggleSkill = (skillId: number) =>
    onChange((prev) => {
      if (prev.skillIds.includes(skillId)) {
        return prev.skillIds.length <= 1
          ? prev
          : { ...prev, skillIds: prev.skillIds.filter((id) => id !== skillId) };
      }
      return { ...prev, skillIds: [...prev.skillIds.slice(-1), skillId] };
    });

  return (
    <>
      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>选择阴阳师 / 英杰</span>
          <span className="lc-tag lc-tag--native">游戏原生支持</span>
        </div>
        <div className="lc-pill-row">
          {ALL_ROLES.map((role) => (
            <Button
              key={role.id}
              size="xs"
              variant="ghost"
              active={onmyoji.roleId === role.id}
              className={`lc-pill-toggle${onmyoji.roleId === role.id ? ' is-active' : ''}`}
              onClick={() => selectRole(role.id)}
            >
              {role.name}
            </Button>
          ))}
        </div>
      </div>

      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>携带技能（任选 2 项）与技能锁</span>
          <span className="lc-tag lc-tag--native">游戏原生支持</span>
        </div>
        <div className="lc-pill-row">
          {skills.map((skill) => (
            <Button
              key={skill.id}
              size="xs"
              variant="ghost"
              active={onmyoji.skillIds.includes(skill.id)}
              className={`lc-pill-toggle${onmyoji.skillIds.includes(skill.id) ? ' is-active' : ''}`}
              onClick={() => toggleSkill(skill.id)}
            >
              {skill.name}
            </Button>
          ))}
        </div>
        <div className="lc-pill-row">
          {lockOptions.map((choice) => (
            <Button
              key={choice.value}
              size="xs"
              variant="ghost"
              active={onmyoji.aiSkill === choice.value}
              className={`lc-pill-toggle lc-skill-lock-btn${onmyoji.aiSkill === choice.value ? ' is-active' : ''}`}
              title={`${choice.label} · ${choice.skillName}`}
              onClick={() => onChange((prev) => ({ ...prev, aiSkill: choice.value }))}
            >
              <span>{choice.label}</span>
              {choice.value !== 'auto' && choice.value !== 's1' && (
                <span className="lc-skill-lock-name">{choice.skillName}</span>
              )}
            </Button>
          ))}
          {!isValidLock && (
            <span className="lc-pill-toggle lc-pill-toggle--warn is-active" title="历史保留行动锁">
              兼容:{formatAiSkillLabel(onmyoji.aiSkill)}
            </span>
          )}
        </div>
      </div>

      <LineupOnmyojiHunlingFields
        onmyoji={onmyoji}
        onChange={onChange}
        onPickHunling={onPickHunling}
      />

      <div className="lc-field-group">
        <div className="lc-field-group-title">
          <span>主角槽位备注</span>
          <span className="lc-tag lc-tag--ext">仅崽记扩展</span>
        </div>
        <Textarea
          rows={2}
          aria-label="主角槽位备注"
          placeholder="如：契灵三灭、星盾切手动等说明..."
          value={onmyoji.note}
          onChange={(e) => onChange((prev) => ({ ...prev, note: e.target.value }))}
        />
      </div>
    </>
  );
});
