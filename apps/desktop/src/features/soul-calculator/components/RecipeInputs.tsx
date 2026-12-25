/** @file 左侧卡片 03：套装模式（含数据驱动六件套）与 2/4/6 主属性多选胶囊。 */
import { memo, useMemo } from 'react';
import { isSixPieceEligibleSuit, ShikigamiAvatar } from '@zaiji/game-assets';
import { Button, ChoiceMenu } from '@zaiji/ui';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import {
  buildSetRulesForMode,
  detectSetPresetMode,
  setPresetModes,
} from '../hooks/set-mode-helpers';
import type { SetRule } from '../model/recipe-types';
import { validSetGroupDirections } from '../model/set-groups';
import { MainAttributePills } from './MainAttributePills';

/** RecipeInputs 的输入与交互契约。 */
interface RecipeInputsProps {
  /** 套装规则及更新函数。 */
  readonly sets: SetRule[];
  readonly setSets: (value: SetRule[]) => void;
  /** 2/4/6 号位主属性限制及更新函数。 */
  readonly mainAttrs: Record<number, string[]>;
  readonly setMainAttrs: (value: Record<number, string[]>) => void;
  /** 可选卡片编号前缀（默认 03，整队模式中按顺序递增）。 */
  readonly kicker?: string;
}

/** 解析套装选择框的默认占位文案，避免嵌套三元表达式。 */
function resolveSuitPlaceholder(set: SetRule): string {
  if (set.anyInDirection) return `任选${set.direction}`;
  if (set.direction === '全部' || set.direction === '散件') return '不限';
  return '请选择套装';
}

/** 方向与件数下拉选项缓存。 */
const DIRECTION_OPTIONS = ['全部', '散件', ...Object.keys(suitDirections)].map((value) => ({
  value,
  label: value,
}));
const COUNT_OPTIONS = [2, 4, 6].map((count) => ({
  value: String(count),
  label: `${count}件`,
}));

/** 编辑套装组合与 2/4/6 号位主属性多选胶囊。 */
export const RecipeInputs = memo(function RecipeInputs({
  sets,
  setSets,
  mainAttrs,
  setMainAttrs,
  kicker = '03',
}: RecipeInputsProps) {
  const activeMode = useMemo(() => detectSetPresetMode(sets), [sets]);

  return (
    <section className="sc-card" aria-label="套装与主属性">
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">{kicker}</span>套装与 2/4/6 主属性
        </h2>
      </div>
      <div className="sc-pill-row" role="group" aria-label="套装组合模式">
        {setPresetModes.map((mode) => (
          <Button
            key={mode.key}
            size="xs"
            variant="ghost"
            shape="pill"
            className={`sc-pill-btn${activeMode === mode.key ? ' active' : ''}`}
            active={activeMode === mode.key}
            onClick={() => setSets(buildSetRulesForMode(mode.key, sets))}
          >
            {mode.label}
          </Button>
        ))}
      </div>

      <div className="sc-set-list">
        {sets.map((set, index) => {
          const canAnyInDir = validSetGroupDirections.includes(set.direction);
          const suitPlaceholder = resolveSuitPlaceholder(set);
          const suitOptions = [
            { value: '', label: suitPlaceholder },
            ...(canAnyInDir && set.count !== 6
              ? [{ value: '__ANY__', label: `同方向任选（${set.direction}）` }]
              : []),
            ...Object.entries(soulCatalog)
              .filter(
                ([, name]) =>
                  (set.count !== 6 || isSixPieceEligibleSuit(name)) &&
                  (set.direction === '全部' ||
                    (suitDirections[set.direction] ?? []).includes(name)),
              )
              .map(([id, name]) => ({
                value: id,
                label: name,
                leading: (
                  <ShikigamiAvatar
                    src={`/assets/souls/${id}.png`}
                    name={name}
                    className="choice-icon"
                  />
                ),
              })),
          ];
          const selectedSuitValue = set.anyInDirection ? '__ANY__' : set.id;
          return (
            <div className="sc-set-row" key={index}>
              <div className="sc-field">
                <span>套装方向 {index + 1}</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`套装方向 ${index + 1}`}
                  value={set.direction}
                  onChange={(direction) =>
                    setSets(
                      sets.map((item, i) =>
                        i === index
                          ? {
                              ...item,
                              direction,
                              id: '',
                              anyInDirection:
                                item.anyInDirection && validSetGroupDirections.includes(direction),
                            }
                          : item,
                      ),
                    )
                  }
                  options={DIRECTION_OPTIONS}
                />
              </div>
              <div className="sc-field">
                <span>套装 {index + 1}</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  searchable
                  searchPlaceholder="输入御魂名称搜索…"
                  ariaLabel={`套装 ${index + 1}`}
                  value={selectedSuitValue}
                  onChange={(value) =>
                    setSets(
                      sets.map((item, i) => {
                        if (i !== index) return item;
                        if (value === '__ANY__') return { ...item, id: '', anyInDirection: true };
                        return { ...item, id: value, anyInDirection: false };
                      }),
                    )
                  }
                  options={suitOptions}
                />
              </div>
              <div className="sc-field">
                <span>件数</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`套装 ${index + 1} 至少件数`}
                  disabled={!set.id && !set.anyInDirection}
                  value={String(set.count)}
                  onChange={(val) =>
                    setSets(
                      sets.map((item, i) => (i === index ? { ...item, count: Number(val) } : item)),
                    )
                  }
                  options={COUNT_OPTIONS}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="sc-help">
        已完整覆盖 78 种御魂两件套加成与首领单件固有属性；散件模式下凑成的普通两件套同样自动计入。
      </p>
      <MainAttributePills mainAttrs={mainAttrs} setMainAttrs={setMainAttrs} />
    </section>
  );
});
