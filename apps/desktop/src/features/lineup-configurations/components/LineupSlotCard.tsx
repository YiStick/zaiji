/** @file 共享单槽位编排卡片：通过 variant="studio" | "immersive" 同时支撑模式 A（3x2）与模式 B（6 列竖卡）。 */
import { memo } from 'react';
import { GAME_RARITY_STYLES, RarityBadge } from '@zaiji/game-assets';
import { IconButton } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type {
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
  SlotAccountHealth,
} from '../model/lineup-types';
import {
  formatAiSkillLabel,
  formatMain246,
  formatSoulComboLabel,
  resolveHeroDisplay,
  resolveSoulDisplay,
} from '../utils/lineup-display';
import {
  buildSlotMetricTags,
  formatSlotMetricName,
  formatSlotSkillLevels,
  formatSlotSpeedText,
  healthTagClass,
} from '../utils/lineup-slot-summary';
import { LineupOnmyojiCard } from './LineupOnmyojiCard';

/** 式神或阴阳师槽位卡的共享属性。 */
interface LineupSlotCardProps {
  /** 视觉样式形态：studio 为紧凑横卡，immersive 为居中竖卡。 */
  readonly variant: 'studio' | 'immersive';
  /** 当前速度排位序号（1~6）。 */
  readonly speedRank: number;
  /** 是否处于选中高亮态。 */
  readonly selected: boolean;
  /** 沉浸模式一图流预览态时隐藏交互排序按钮。 */
  readonly previewMode?: boolean;
  /** 槽位索引（0~4 为式神，5 为阴阳师），用于沉浸模式左右调序。 */
  readonly slotIndex: number;
  /** 式神槽位数据（与 onmyoji 二选一）。 */
  readonly slot?: ShikigamiSlotConfig;
  /** 阴阳师槽位数据（与 slot 二选一）。 */
  readonly onmyoji?: OnmyojiSlotConfig;
  /** 对应槽位的账号练度体检状态。 */
  readonly health?: SlotAccountHealth;
  /** 点击选中当前槽位。 */
  readonly onSelect: (slotId: string) => void;
  /** 沉浸模式下左右微调式神顺序的回调。 */
  readonly onMoveSlot?: (index: number, delta: -1 | 1) => void;
}

/**
 * 渲染单个式神或阴阳师槽位编排卡。
 * @param props 槽位数据、排位、样式形态与交互回调。
 * @returns 单张可交互槽位卡。
 */
export const LineupSlotCard = memo(function LineupSlotCard({
  variant,
  speedRank,
  selected,
  previewMode = false,
  slotIndex,
  slot,
  onmyoji,
  health,
  onSelect,
  onMoveSlot,
}: LineupSlotCardProps) {
  if (onmyoji) {
    return (
      <LineupOnmyojiCard
        variant={variant}
        speedRank={speedRank}
        selected={selected}
        previewMode={previewMode}
        onmyoji={onmyoji}
        onSelect={onSelect}
      />
    );
  }
  if (!slot) return null;

  const isImmersive = variant === 'immersive';
  const avatarSize = isImmersive ? 58 : 44;
  const hero = resolveHeroDisplay(slot.heroId);
  const mainSoul = resolveSoulDisplay(slot.soul.mainSetId);
  const subSoul = resolveSoulDisplay(slot.soul.subSetId);
  const speedText = formatSlotSpeedText(slot);
  const metricTags = buildSlotMetricTags(slot);
  const subHeroName =
    slot.substitutes.length > 0 ? resolveHeroDisplay(slot.substitutes[0]).name : null;

  return (
    <div
      role="button"
      tabIndex={0}
      className={`lc-slot-card${isImmersive ? ' lc-slot-card--immersive' : ''}${selected && !previewMode ? ' is-selected' : ''}`}
      onClick={() => onSelect(slot.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(slot.id);
        }
      }}
    >
      <div className="lc-slot-top">
        <span className="lc-slot-order lc-tabular">
          {speedRank}速 · {speedText}
        </span>
        {isImmersive && !previewMode && onMoveSlot ? (
          <div className="lc-slot-move-row">
            <IconButton
              size="xs"
              variant="ghost"
              shape="default"
              className="lc-slot-move-btn"
              label={`左移 ${hero.name}`}
              customIcon="‹"
              disabled={slotIndex <= 0}
              onClick={(event) => {
                event.stopPropagation();
                onMoveSlot(slotIndex, -1);
              }}
            />
            <IconButton
              size="xs"
              variant="ghost"
              shape="default"
              className="lc-slot-move-btn"
              label={`右移 ${hero.name}`}
              customIcon="›"
              disabled={slotIndex >= 4}
              onClick={(event) => {
                event.stopPropagation();
                onMoveSlot(slotIndex, 1);
              }}
            />
          </div>
        ) : (
          <span className="lc-tag lc-tag--accent">{formatAiSkillLabel(slot.aiSkill)}</span>
        )}
      </div>
      <div className="lc-slot-hero-row">
        {hero.avatar ? (
          <AssetImage
            src={hero.avatar}
            alt={hero.name}
            width={avatarSize}
            height={avatarSize}
            className="lc-slot-avatar"
          />
        ) : (
          <div className="lc-slot-avatar" aria-hidden="true" />
        )}
        <div className="lc-slot-hero-info">
          <div className="lc-slot-hero-name">
            {Object.hasOwn(GAME_RARITY_STYLES, hero.rarity) ? (
              <RarityBadge rarity={hero.rarity} size="sm" />
            ) : (
              <span className="lc-panel-sub">{hero.rarity}</span>
            )}
            <span>{hero.name}</span>
          </div>
          <div className="lc-slot-subline">
            {slot.alias} · 技能 {formatSlotSkillLevels(slot.skills)}
          </div>
        </div>
      </div>
      <div className="lc-soul-strip">
        <div className="lc-soul-icons">
          {mainSoul.icon && (
            <AssetImage
              src={mainSoul.icon}
              alt={mainSoul.name}
              width={22}
              height={22}
              className="lc-soul-icon"
            />
          )}
          {subSoul.icon && (
            <AssetImage
              src={subSoul.icon}
              alt={subSoul.name}
              width={22}
              height={22}
              className="lc-soul-icon"
            />
          )}
        </div>
        <div className="lc-soul-text">
          <div className="lc-soul-names">{formatSoulComboLabel(slot.soul)}</div>
          <div className="lc-soul-246">
            {formatMain246(slot.soul)} · {formatSlotMetricName(slot.soul)}
          </div>
        </div>
      </div>
      <div className="lc-slot-metrics">
        {metricTags.map((tag) => (
          <span key={tag} className="lc-tag lc-tag--neutral lc-tabular">
            {tag}
          </span>
        ))}
        {isImmersive && (
          <span className="lc-tag lc-tag--accent">{formatAiSkillLabel(slot.aiSkill)}</span>
        )}
      </div>
      {slot.note && <div className="lc-slot-note">{slot.note}</div>}
      <div className="lc-slot-foot">
        <span className={`lc-tag ${healthTagClass(health?.status)}`}>
          {health?.label ?? '未读号'}
        </span>
        {subHeroName && <span className="lc-panel-sub">替:{subHeroName}</span>}
      </div>
    </div>
  );
});
