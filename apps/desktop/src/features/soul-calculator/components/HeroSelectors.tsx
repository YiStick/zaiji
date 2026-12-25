/** @file 顶部横栏式神身份条：头像、式神选择、胶囊稀有度筛选与星级/等级/觉醒同行排布。 */
import { memo, useId, useMemo, useState } from 'react';
import { RarityFilterPills } from '@zaiji/game-assets';
import { ChoiceMenu } from '@zaiji/ui';
import { resolveShikigamiAvatar } from '../../../shared/catalog/shikigami-catalog';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { useHeroPanel } from '../hooks/useHeroPanel';
import { heroLevelRange } from '../model/hero-levels';
import { referenceRarity } from '../model/hero-reference';
import { buildHeroChoiceOptions } from './HeroChoiceOptions';

const STAR_OPTIONS = [2, 3, 4, 5, 6].map((item) => ({
  value: String(item),
  label: `${item} 星`,
}));
const AWAKE_OPTIONS = [
  { value: 'awake', label: '已觉醒' },
  { value: 'unawakened', label: '未觉醒' },
];
const NO_AWAKE_OPTIONS = [{ value: 'none', label: '无觉醒形态' }];

/** 选择器与面板状态由同一控制器管理。 */
interface HeroSelectorsProps {
  /** 式神形态控制器。 */
  readonly controller: ReturnType<typeof useHeroPanel>;
}

/** 展示横向紧凑的式神头像、选择框、胶囊稀有度与星级/等级/觉醒控制条。 */
export const HeroSelectors = memo(function HeroSelectors({ controller }: HeroSelectorsProps) {
  /** 分类只影响可选名单，不擅自替用户选择另一式神。 */
  const [rarity, setRarity] = useState<string>('全部');
  const [avatarErrorId, setAvatarErrorId] = useState<string | null>(null);
  const idPrefix = useId();
  const { selection, select, hero } = controller;
  const range = heroLevelRange(selection.star);
  /** 外部重置或阵容交接切换到其他品级式神时，自动回显「全部」避免选项列表缺失当前式神。 */
  const effectiveRarity =
    rarity !== '全部' && selection.name && referenceRarity(selection.name) !== rarity
      ? '全部'
      : rarity;

  const heroOptions = useMemo(
    () => buildHeroChoiceOptions({ rarity: effectiveRarity, includeManual: true }),
    [effectiveRarity],
  );
  const levelOptions = useMemo(
    () =>
      Array.from({ length: range.max - range.min + 1 }, (_, index) => {
        const lv = range.min + index;
        return { value: String(lv), label: `${lv} 级` };
      }),
    [range.max, range.min],
  );

  const avatarSrc = hero ? resolveShikigamiAvatar(hero.id) : null;
  const showAvatar = !!avatarSrc && avatarErrorId !== hero?.id;

  return (
    <div className="sc-hero-strip">
      <div className="sc-field sc-hero-rarity-field">
        <span className="sc-field-label">稀有度筛选</span>
        <RarityFilterPills
          value={effectiveRarity}
          onChange={(item) => {
            setRarity(item);
            if (item !== '全部' && referenceRarity(selection.name) !== item) {
              select({ name: '' });
            }
          }}
        />
      </div>

      <div className="sc-hero-identity">
        {showAvatar && hero ? (
          <AssetImage
            className="sc-hero-avatar"
            src={avatarSrc}
            alt={`${hero.name}头像`}
            width={40}
            height={40}
            onError={() => setAvatarErrorId(hero.id)}
          />
        ) : (
          <span className="sc-hero-avatar sc-hero-avatar-fallback" aria-hidden="true">
            {selection.name ? selection.name.slice(0, 1) : '式'}
          </span>
        )}
        <div className="sc-field sc-hero-select-field">
          <label htmlFor={`${idPrefix}-hero`}>选择式神参考面板</label>
          <ChoiceMenu
            id={`${idPrefix}-hero`}
            size="sm"
            fullWidth
            searchable
            showTriggerLeading={false}
            searchPlaceholder="输入式神名称搜索…"
            ariaLabel="选择式神参考面板"
            value={selection.name}
            onChange={(name) => select({ name })}
            options={heroOptions}
          />
        </div>
      </div>

      <div className="sc-hero-stage">
        <div className="sc-field">
          <label htmlFor={`${idPrefix}-star`}>星级</label>
          <ChoiceMenu
            id={`${idPrefix}-star`}
            size="sm"
            fullWidth
            ariaLabel="星级"
            value={String(selection.star)}
            onChange={(val) => select({ star: Number(val) })}
            options={STAR_OPTIONS}
          />
        </div>
        <div className="sc-field">
          <label htmlFor={`${idPrefix}-level`}>等级</label>
          <ChoiceMenu
            id={`${idPrefix}-level`}
            size="sm"
            fullWidth
            ariaLabel="等级"
            value={String(selection.level)}
            onChange={(val) => select({ level: Number(val) })}
            options={levelOptions}
          />
        </div>
        <div className="sc-field">
          <label htmlFor={`${idPrefix}-awake`}>觉醒状态</label>
          <ChoiceMenu
            id={`${idPrefix}-awake`}
            size="sm"
            fullWidth
            ariaLabel="觉醒状态"
            disabled={!hero?.canAwaken}
            value={selection.awake}
            onChange={(val) => select({ awake: val as typeof selection.awake })}
            options={hero?.canAwaken ? AWAKE_OPTIONS : NO_AWAKE_OPTIONS}
          />
        </div>
      </div>
    </div>
  );
});
