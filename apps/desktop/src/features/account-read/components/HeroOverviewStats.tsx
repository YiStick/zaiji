/** @file 渲染式神页签顶部图鉴统计与达摩库存概览条，品级配色与字形统一复用 @zaiji/game-assets。 */
import type { CSSProperties } from 'react';
import {
  GAME_RARITY_STYLES,
  RarityBadge,
  ShikigamiAvatar,
  getRarityStyle,
} from '@zaiji/game-assets';
import { Button } from '@zaiji/ui';
import type {
  DarumaStatItem,
  HeroOverviewCategory,
  HeroOverviewDataState,
  RarityStatItem,
} from '../model/hero-overview-types';

/** HeroOverviewStats 组件输入契约。 */
export interface HeroOverviewStatsProps {
  /** 历史图鉴读取状态。 */
  readonly collectionState: HeroOverviewDataState;
  /** 顶部 7 项稀有度/联动图鉴统计。 */
  readonly rarityStats: readonly RarityStatItem[];
  /** 顶部达摩数量与条件展示的鬼武达摩星级。 */
  readonly darumaStats: readonly DarumaStatItem[];
  /** 当前选中的稀有度筛选；为空表示显示全部分组。 */
  readonly activeCategory: HeroOverviewCategory | null;
  /** 点击稀有度统计卡时的筛选切换回调。 */
  readonly onToggleCategory: (category: HeroOverviewCategory) => void;
}

/**
 * 为内置游戏品级生成明暗双底色 CSS 变量，复用组件库原版游戏品级色值。
 * @param category 统计分类键。
 * @returns 内联 CSS 变量对象；联动等非原版品级返回 undefined。
 */
function buildRarityCssVars(category: HeroOverviewCategory): CSSProperties | undefined {
  if (!Object.hasOwn(GAME_RARITY_STYLES, category)) return undefined;
  const style = getRarityStyle(category);
  return {
    '--z-rarity-fg-light': style.glyphColor,
    '--z-rarity-fg-dark': style.darkGlyphColor,
  } as CSSProperties;
}

/**
 * 渲染式神页签顶部两行统计区：第一行为 7 项原版品级配色图鉴进度，第二行为达摩统计。
 * @param props 图鉴统计、达摩统计、选中分类及切换回调。
 * @returns 顶部统计概览区域。
 */
export function HeroOverviewStats({
  collectionState,
  rarityStats,
  darumaStats,
  activeCategory,
  onToggleCategory,
}: HeroOverviewStatsProps) {
  return (
    <div className="hero-overview-stats" role="region" aria-label="式神与达摩统计">
      <div className="hero-stat-grid hero-stat-grid--rarity">
        {rarityStats.map((item) => {
          const active = activeCategory === item.category;
          const isGameRarity = Object.hasOwn(GAME_RARITY_STYLES, item.category);
          const rarityVars = buildRarityCssVars(item.category);
          const ready = collectionState === 'ready' && item.collected !== null;
          const valueState = !ready ? 'muted' : isGameRarity ? 'rarity' : 'collab';
          return (
            <Button
              key={item.category}
              size="auto"
              variant="ghost"
              active={active}
              style={rarityVars}
              className="hero-stat-tile hero-stat-tile--rarity z-focusable"
              aria-pressed={active}
              title={active ? `取消筛选 ${item.label}` : `按 ${item.label} 筛选下方分组`}
              onClick={() => onToggleCategory(item.category)}
            >
              {isGameRarity ? (
                <span className="hero-stat-rarity-badge">
                  <RarityBadge rarity={item.category} size="md" />
                  {(item.category === 'R' || item.category === 'N') && (
                    <span className="hero-stat-rarity-suffix">卡</span>
                  )}
                </span>
              ) : (
                <span className="hero-stat-collab-label">{item.label}</span>
              )}
              <span
                className="hero-stat-value z-num"
                data-state={valueState}
                data-complete={ready && item.complete ? 'true' : 'false'}
              >
                {ready ? (
                  <>
                    <span>{item.collected}</span>
                    <span
                      className={
                        item.complete ? 'hero-stat-denom-complete' : 'hero-stat-denom-partial'
                      }
                    >
                      /{item.total}
                    </span>
                  </>
                ) : collectionState === 'failed' ? (
                  '读取失败'
                ) : (
                  '未读取'
                )}
              </span>
            </Button>
          );
        })}
      </div>

      <div className="hero-stat-grid hero-stat-grid--daruma" data-count={darumaStats.length}>
        {darumaStats.map((item) => (
          <div key={item.heroId} className="hero-stat-tile hero-stat-tile--daruma">
            <ShikigamiAvatar
              src={item.avatar}
              name={item.label}
              className="hero-stat-daruma-avatar"
            />
            <div className="hero-stat-daruma-copy">
              <div className="hero-stat-daruma-main">
                <span className="hero-stat-label">{item.label}</span>
                <span
                  className="hero-stat-value z-num"
                  data-state={item.available ? 'accent' : 'muted'}
                >
                  {item.valueText}
                </span>
              </div>
              {item.detailText && <span className="hero-stat-detail z-num">{item.detailText}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
