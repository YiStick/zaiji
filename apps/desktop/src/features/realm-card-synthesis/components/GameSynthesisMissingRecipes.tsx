/** @file 以宽弹框卡片清单展示游戏方案缺失的本批配方，含三槽图标、目的、预期结果与直达跳转。 */
import { RealmCardIcon, RealmCardRecipeDisplay } from '@zaiji/game-assets';
import { Badge, Button, Dialog } from '@zaiji/ui';
import type { GameSynthesisScheme } from '../model/game-synthesis-code';
import type { GameStepAdvice } from '../model/game-synthesis-optimization';
import type { SynthesisStock } from '../model/synthesis-inventory';
import type { StarRange } from '../model/synthesis-plan';
import type { SynthesisTarget } from '../model/synthesis-preferences';
import { mapGameSlotsToRecipeData, SYNTHESIS_POOL_LABELS } from './game-synthesis-labels';

/** 缺失方案弹框的展示数据与交互回调。 */
interface GameSynthesisMissingRecipesProps {
  /** 按库存推荐的执行顺序列出原方案缺少的配方。 */
  readonly missing: readonly GameStepAdvice[];
  /** 已导入的游戏方案清单，用于在修改按钮中展示对应方案名。 */
  readonly schemes?: readonly GameSynthesisScheme[];
  /** 有可执行配方时才提示现有方案已覆盖。 */
  readonly hasPlan: boolean;
  /** 已读取的角色库存，用于优先挑选有库存代表图标。 */
  readonly stock: SynthesisStock | null;
  /** 主目标卡种，用于标明预期结果中可能命中的留用卡图标。 */
  readonly target?: SynthesisTarget;
  /** 定位到可修改的原方案。 */
  readonly onSelect: (index: number) => void;
  /** 关闭缺失方案弹框。 */
  readonly onClose: () => void;
}

/** 格式化星级区间文字。@param range 最小与最大星级。@returns 单星或闭区间。 */
function formatHitRange(range: StarRange): string {
  return range[0] === range[1] ? `${range[0]} 星` : `${range[0]}–${range[1]} 星`;
}

/** 构造修改旧方案按钮的文案。@param index 原方案零起始索引。@param schemes 原方案清单。@returns 含序号与名称的操作文案。 */
function formatEditActionLabel(index: number, schemes?: readonly GameSynthesisScheme[]): string {
  /** scheme 存在时附带游戏原名，便于用户在长列表中立即对应。 */
  const scheme = schemes?.[index];
  if (!scheme) return `改第 ${index + 1} 条`;
  return `改第 ${index + 1} 条 · ${scheme.name || '未命名方案'}`;
}

/** 以弹框卡片列表展示缺失方案。@param props 缺失记录、原清单、库存及回调。@returns 宽幅详情弹框。 */
export function GameSynthesisMissingRecipes({
  missing,
  schemes,
  hasPlan,
  stock,
  target = 'taiko',
  onSelect,
  onClose,
}: GameSynthesisMissingRecipesProps) {
  /** toCreate 与 toEdit 统计需新建及可复用旧方案改写的条数。 */
  const toCreate = missing.filter((advice) => advice.sourceIndex === null).length;
  const toEdit = missing.length - toCreate;
  const primaryName = target === 'taiko' ? '太鼓' : '斗鱼';
  const otherName = target === 'taiko' ? '斗鱼' : '太鼓';
  /** summary 区分全部覆盖、暂无可排与需补齐明细。 */
  const summary =
    missing.length > 0
      ? `需新建 ${toCreate} 条 / 需修改 ${toEdit} 条。太阴槽只勾太阴，非太阴槽排除留用卡。`
      : hasPlan
        ? '现有方案已覆盖本批配方。'
        : '当前库存没有可排的配方。';

  /** 跳转定位原方案并自动关闭弹框。@param index 原方案零起始索引。@returns 无返回值。 */
  function handleSelect(index: number): void {
    onSelect(index);
    onClose();
  }

  return (
    <Dialog
      open
      size="lg"
      title="缺失方案"
      closeLabel="关闭"
      onClose={onClose}
      className="synthesis-missing-dialog"
    >
      <div className="synthesis-missing-summary">
        <p className="synthesis-missing-summary-text">{summary}</p>
        {missing.length > 0 && (
          <span className="synthesis-total">
            缺 <strong>{missing.length}</strong> 条
          </span>
        )}
      </div>

      {missing.length > 0 && (
        <ol className="synthesis-missing-list" aria-label="缺失方案清单">
          {missing.map(({ order, step, sourceIndex, targetSlots }) => {
            /** targetHitRange 与 otherKeptHitRange 用于渲染带图标的留用卡命中胶囊。 */
            const { targetHitRange, otherKeptHitRange } = step.expectation;
            return (
              <li key={order} className="synthesis-missing-card">
                <div className="synthesis-missing-card-head">
                  <div className="synthesis-step-identity">
                    <span className="synthesis-step-order">第 {order} 步</span>
                    <span className="synthesis-missing-pool">
                      {SYNTHESIS_POOL_LABELS[step.pool]}
                    </span>
                    <span className="synthesis-step-purpose-tag">{step.purposeLabel}</span>
                  </div>
                  <div className="synthesis-missing-card-actions">
                    <span className="synthesis-missing-times">
                      <strong>{step.times.toLocaleString('zh-CN')}</strong> 次
                    </span>
                    {sourceIndex === null ? (
                      <Badge tone="brand">新建方案</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="synthesis-missing-edit-btn"
                        onClick={() => handleSelect(sourceIndex)}
                      >
                        {formatEditActionLabel(sourceIndex, schemes)}
                      </Button>
                    )}
                  </div>
                </div>

                {targetSlots && (
                  <div className="synthesis-missing-recipe">
                    <RealmCardRecipeDisplay
                      slots={mapGameSlotsToRecipeData(targetSlots, stock, step.stage)}
                      label={`第 ${order} 步建议槽位`}
                      variant="compact"
                      showDetailsToggle={false}
                    />
                  </div>
                )}

                <div className="synthesis-step-info">
                  <div className="synthesis-step-info-block">
                    <span className="synthesis-step-info-label">合成目的</span>
                    <p className="synthesis-step-info-text">{step.purposeDetail}</p>
                  </div>
                  <div className="synthesis-step-info-block">
                    <span className="synthesis-step-info-label">预期结果</span>
                    <p className="synthesis-step-info-text">{step.expectation.summary}</p>
                    {(targetHitRange || otherKeptHitRange) && (
                      <div className="synthesis-step-hits" aria-label="可能命中留用卡">
                        {targetHitRange && (
                          <span className="synthesis-step-hit-chip">
                            <RealmCardIcon name={primaryName} star={targetHitRange[1]} size="sm" />
                            <span>
                              {formatHitRange(targetHitRange)}
                              {primaryName}
                            </span>
                          </span>
                        )}
                        {otherKeptHitRange && (
                          <span className="synthesis-step-hit-chip">
                            <RealmCardIcon name={otherName} star={otherKeptHitRange[1]} size="sm" />
                            <span>
                              {formatHitRange(otherKeptHitRange)}
                              {otherName}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                    {step.expectation.note && (
                      <p className="synthesis-step-info-note">{step.expectation.note}</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Dialog>
  );
}
