/** @file 式神头像、稀有度筛选与星级/等级/觉醒选择，星级控制等级上限。 */
import { memo, useId, useMemo, useState } from 'react';
import { ChoiceMenu, RadioGroup } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { useHeroPanel } from '../hooks/useHeroPanel';
import { heroLevelRange } from '../model/hero-levels';
import { heroReferences, referenceRarity } from '../model/hero-reference';

/** 稀有度筛选顺序。 */
const RARITY_OPTIONS = ['全部', 'UR', 'SP', 'SSR', 'SR', 'R', 'N'] as const;
const RARITY_RADIO_OPTIONS = RARITY_OPTIONS.map((item) => ({ value: item, label: item }));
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

/** 展示式神头像、稀有度胶囊与形态选择。 */
export const HeroSelectors = memo(function HeroSelectors({ controller }: HeroSelectorsProps) {
  /** 分类只影响可选名单，不擅自替用户选择另一式神。 */
  const [rarity, setRarity] = useState<string>('全部');
  const [avatarErrorId, setAvatarErrorId] = useState<string | null>(null);
  const idPrefix = useId();
  const { selection, select, hero, source } = controller;
  const range = heroLevelRange(selection.star);

  const heroOptions = useMemo(
    () => [
      { value: '', label: '手动填写' },
      ...heroReferences
        .filter((item) => rarity === '全部' || item.rarity === rarity)
        .map((item) => ({ value: item.name, label: `${item.name}（${item.rarity}）` })),
    ],
    [rarity],
  );
  const levelOptions = useMemo(
    () =>
      Array.from({ length: range.max - range.min + 1 }, (_, index) => {
        const lv = range.min + index;
        return { value: String(lv), label: `${lv} 级` };
      }),
    [range.max, range.min],
  );

  const avatarSrc = hero ? `/assets/shikigami/${hero.id}.png` : null;
  const showAvatar = !!avatarSrc && avatarErrorId !== hero?.id;

  return (
    <>
      <div className="sc-hero-banner">
        {showAvatar && hero ? (
          <AssetImage
            className="sc-hero-avatar"
            src={avatarSrc}
            alt={`${hero.name}头像`}
            width={42}
            height={42}
            onError={() => setAvatarErrorId(hero.id)}
          />
        ) : (
          <span className="sc-hero-avatar sc-hero-avatar-fallback" aria-hidden="true">
            {selection.name ? selection.name.slice(0, 1) : '式'}
          </span>
        )}
        <div className="sc-hero-meta">
          <div className="sc-field">
            <label htmlFor={`${idPrefix}-hero`}>选择式神参考面板</label>
            <ChoiceMenu
              id={`${idPrefix}-hero`}
              size="sm"
              ariaLabel="选择式神参考面板"
              value={selection.name}
              onChange={(name) => select({ name })}
              options={heroOptions}
            />
          </div>
        </div>
      </div>

      <fieldset className="sc-rarity-fieldset">
        <legend>稀有度筛选</legend>
        <RadioGroup
          ariaLabel="稀有度筛选"
          className="sc-pill-row"
          value={rarity}
          options={RARITY_RADIO_OPTIONS}
          onChange={(item) => {
            setRarity(item);
            if (item !== '全部' && referenceRarity(selection.name) !== item) {
              select({ name: '' });
            }
          }}
        />
      </fieldset>

      <div className="sc-grid-3">
        <div className="sc-field">
          <label htmlFor={`${idPrefix}-star`}>星级</label>
          <ChoiceMenu
            id={`${idPrefix}-star`}
            size="sm"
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
            ariaLabel="觉醒状态"
            disabled={!hero?.canAwaken}
            value={selection.awake}
            onChange={(val) => select({ awake: val as typeof selection.awake })}
            options={hero?.canAwaken ? AWAKE_OPTIONS : NO_AWAKE_OPTIONS}
          />
        </div>
      </div>
      {source === 'owned' && <p className="sc-help">已自动采用当前角色该式神的最高星级与等级。</p>}
      {source === 'fallback' && (
        <p className="sc-help">当前角色未读取到该式神实例，默认采用六星 40 级官方面板。</p>
      )}
    </>
  );
});
