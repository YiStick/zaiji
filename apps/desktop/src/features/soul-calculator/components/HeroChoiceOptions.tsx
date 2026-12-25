/** @file 构造带式神头像、品级分组与置顶默认式神（须佐之男）的 ChoiceMenu 选项清单。 */
import { ShikigamiAvatar } from '@zaiji/game-assets';
import type { ChoiceOption } from '@zaiji/ui';
import { resolveShikigamiAvatar } from '../../../shared/catalog/shikigami-catalog';
import type { HeroReference } from '../hero-panels/panel-data';
import { defaultHeroName, heroReferences } from '../model/hero-reference';

/** 生成式神下拉选项入参。 */
export interface BuildHeroChoiceOptionsInput {
  /** 当前稀有度筛选值（默认「全部」）。 */
  readonly rarity?: string;
  /** 是否在顶部提供「手动填写」项（单式神面板支持手填，整队成员必选具体式神）。 */
  readonly includeManual?: boolean;
}

/** 将单个式神参考项转为带懒加载头像的下拉选项。 */
function toHeroOption(item: HeroReference, group: string): ChoiceOption {
  return {
    value: item.name,
    label: `${item.name}（${item.rarity}）`,
    group,
    leading: (
      <span className="sc-hero-option-avatar" aria-hidden="true">
        <ShikigamiAvatar
          src={resolveShikigamiAvatar(item.id)}
          name={item.name}
          className="choice-icon"
        />
      </span>
    ),
  };
}

/**
 * 构造按「顶部默认推荐（须佐之男）→ 品级分组（UR→N）与新式神优先」排列的式神下拉选项。
 * @param input 稀有度过滤与手动填写开关。
 * @returns 去重且携带头像节点的 ChoiceOption 列表。
 */
export function buildHeroChoiceOptions({
  rarity = '全部',
  includeManual = false,
}: BuildHeroChoiceOptionsInput = {}): ChoiceOption[] {
  const options: ChoiceOption[] = [];
  const defaultHero = heroReferences.find((item) => item.name === defaultHeroName);
  const pinDefault = Boolean(defaultHero && (rarity === '全部' || defaultHero.rarity === rarity));

  if (pinDefault && defaultHero) {
    options.push(toHeroOption(defaultHero, '默认推荐'));
  }
  if (includeManual) {
    options.push({
      value: '',
      label: '手动填写',
      group: pinDefault ? '默认推荐' : undefined,
      leading: (
        <span className="sc-hero-option-manual-icon" aria-hidden="true">
          手
        </span>
      ),
    });
  }

  for (const item of heroReferences) {
    if (rarity !== '全部' && item.rarity !== rarity) continue;
    if (pinDefault && item.name === defaultHeroName) continue;
    options.push(toHeroOption(item, item.rarity));
  }
  return options;
}
