/**
 * @file 阴阳师/英杰与契灵槽位展示卡，供 LineupSlotCard 委托渲染，支持 studio 与 immersive 双形态。
 */
import { memo } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { OnmyojiSlotConfig } from '../model/lineup-types';
import {
  formatAiSkillLabel,
  resolveHunlingDisplay,
  resolveRoleDisplay,
} from '../utils/lineup-display';
import { CONTRACT_SPIRIT_MAP, ROLE_SKILL_PRESETS } from '../utils/lineup-display-data';

/** 阴阳师槽位卡入参。 */
interface LineupOnmyojiCardProps {
  /** 样式形态、速度顺位、选中状态与预览模式。 */
  readonly variant: 'studio' | 'immersive';
  readonly speedRank: number;
  readonly selected: boolean;
  readonly previewMode: boolean;
  readonly onmyoji: OnmyojiSlotConfig;
  readonly onSelect: (slotId: string) => void;
}

/**
 * 渲染阴阳师/英杰与契灵槽位卡片。
 * @param props 阴阳师数据及交互状态。
 * @returns 阴阳师编排卡。
 */
export const LineupOnmyojiCard = memo(function LineupOnmyojiCard({
  variant,
  speedRank,
  selected,
  previewMode,
  onmyoji,
  onSelect,
}: LineupOnmyojiCardProps) {
  const isImmersive = variant === 'immersive';
  const avatarSize = isImmersive ? 58 : 44;
  const role = resolveRoleDisplay(onmyoji.roleId);
  const hunling = resolveHunlingDisplay(onmyoji.hunlingId, onmyoji.hunlingShiny);
  const skillList = ROLE_SKILL_PRESETS[onmyoji.roleId] ?? [];
  const skillNames = onmyoji.skillIds
    .map((id) => skillList.find((item) => item.id === id)?.name ?? `#${id}`)
    .join(' / ');
  const marksText = onmyoji.hunlingMarks
    .map((id) => CONTRACT_SPIRIT_MAP[String(id)]?.name ?? `术印#${id}`)
    .join(' · ');

  return (
    <div
      role="button"
      tabIndex={0}
      className={`lc-slot-card is-onmyoji${isImmersive ? ' lc-slot-card--immersive' : ''}${selected && !previewMode ? ' is-selected' : ''}`}
      onClick={() => onSelect('onmyoji')}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect('onmyoji');
        }
      }}
    >
      <div className="lc-slot-top">
        <span className="lc-slot-order lc-tabular">
          {speedRank}速 · {onmyoji.speed}
        </span>
        <span className="lc-tag lc-tag--accent">{formatAiSkillLabel(onmyoji.aiSkill)}</span>
      </div>
      <div className="lc-slot-hero-row">
        <AssetImage
          src={role.avatar}
          alt={role.name}
          width={avatarSize}
          height={avatarSize}
          className="lc-slot-avatar"
        />
        <div className="lc-slot-hero-info">
          <div className="lc-slot-hero-name">
            <span className="lc-rarity-pill">{role.groupLabel}</span>
            <span>{role.name}</span>
          </div>
          <div className="lc-slot-subline">技能：{skillNames || '默认技能'}</div>
        </div>
      </div>
      <div className="lc-soul-strip">
        {hunling.icon && (
          <div className="lc-soul-icons">
            <AssetImage
              src={hunling.icon}
              alt={hunling.name}
              width={22}
              height={22}
              className="lc-soul-icon"
            />
          </div>
        )}
        <div className="lc-soul-text">
          <div className="lc-soul-names">契灵：{hunling.name}</div>
          <div className="lc-soul-246">{marksText || '无特殊术印要求'}</div>
        </div>
      </div>
      {onmyoji.note && <div className="lc-slot-note">{onmyoji.note}</div>}
      <div className="lc-slot-foot">
        <span className="lc-tag lc-tag--native">主角 {onmyoji.level}级</span>
        {!previewMode && <span className="lc-panel-sub">点选调技能/契灵</span>}
      </div>
    </div>
  );
});
