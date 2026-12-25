/** @file 跨成员配速与面板关系编辑器（如 1速 > 2速、主输出攻击最高）。 */
import { memo, useMemo } from 'react';
import { Button, Checkbox, ChoiceMenu, IconButton, NumberInput } from '@zaiji/ui';
import type { TeamDraftMember } from '../hooks/team-draft';
import { panelMetrics } from '../model/config';
import type { TeamRelation } from '../model/evaluation-types';
import type { PanelStats } from '../model/panel';

/** 比较运算符与属性下拉选项缓存。 */
const OPERATOR_OPTIONS: { value: TeamRelation['operator']; label: string }[] = [
  { value: 'gt', label: '严格大于 (>)' },
  { value: 'gte', label: '大于等于 (≥)' },
  { value: 'lt', label: '严格小于 (<)' },
  { value: 'lte', label: '小于等于 (≤)' },
];
const STAT_OPTIONS = panelMetrics.map((item) => ({ value: item.key, label: item.name }));

/** 跨成员约束编辑器契约。 */
interface TeamRelationEditorProps {
  /** 成员清单与当前约束列表。 */
  readonly members: readonly TeamDraftMember[];
  readonly relations: readonly TeamRelation[];
  /** 全局排除预设占用开关。 */
  readonly excludePresets: boolean;
  readonly onExcludePresetsChange: (value: boolean) => void;
  /** 增删改与一键生成配速链回调。 */
  readonly onAdd: () => void;
  readonly onUpdate: (index: number, next: TeamRelation) => void;
  readonly onRemove: (index: number) => void;
  readonly onGenerateSpeedChain: () => void;
  /** 可选卡片编号前缀，默认 05。 */
  readonly kicker?: string;
}

/** 展示整队跨成员约束编辑器。 */
export const TeamRelationEditor = memo(function TeamRelationEditor({
  members,
  relations,
  excludePresets,
  onExcludePresetsChange,
  onAdd,
  onUpdate,
  onRemove,
  onGenerateSpeedChain,
  kicker = '05',
}: TeamRelationEditorProps) {
  const memberOptions = useMemo(
    () => members.map((member) => ({ value: member.id, label: member.heroName })),
    [members],
  );

  return (
    <section className="sc-card" aria-label="跨成员配速与面板约束">
      <div className="sc-card-head">
        <h2 className="sc-card-title">
          <span className="sc-card-kicker">{kicker}</span>跨成员约束与全局过滤
        </h2>
        <div className="sc-pill-row">
          <Button
            size="sm"
            variant="secondary"
            disabled={members.length < 2}
            onClick={onGenerateSpeedChain}
          >
            按顺序生成配速链
          </Button>
          <Button size="sm" variant="secondary" disabled={members.length < 2} onClick={onAdd}>
            ＋ 添加关系
          </Button>
        </div>
      </div>

      <Checkbox
        className="sc-check-item"
        checked={excludePresets}
        onChange={onExcludePresetsChange}
        label="全队统一排除已保存预设与方案占用的御魂"
      />

      {relations.length === 0 ? (
        <p className="sc-help">暂未设置跨成员速度或攻击关系；整队求解仍会自动保证零御魂抢占。</p>
      ) : (
        <div className="sc-relation-list">
          {relations.map((rel, index) => (
            <div className="sc-relation-row" key={index}>
              <div className="sc-field">
                <span>左侧式神</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`关系 ${index + 1} 左侧式神`}
                  value={rel.left}
                  onChange={(left) => onUpdate(index, { ...rel, left })}
                  options={memberOptions}
                />
              </div>
              <div className="sc-field">
                <span>左侧属性</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`关系 ${index + 1} 左侧属性`}
                  value={rel.leftStat}
                  onChange={(leftStat) =>
                    onUpdate(index, { ...rel, leftStat: leftStat as keyof PanelStats })
                  }
                  options={STAT_OPTIONS}
                />
              </div>
              <div className="sc-field">
                <span>右侧式神</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`关系 ${index + 1} 右侧式神`}
                  value={rel.right}
                  onChange={(right) => onUpdate(index, { ...rel, right })}
                  options={memberOptions}
                />
              </div>
              <div className="sc-field">
                <span>右侧属性</span>
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`关系 ${index + 1} 右侧属性`}
                  value={rel.rightStat}
                  onChange={(rightStat) =>
                    onUpdate(index, { ...rel, rightStat: rightStat as keyof PanelStats })
                  }
                  options={STAT_OPTIONS}
                />
              </div>
              <div className="sc-relation-op">
                <ChoiceMenu
                  size="sm"
                  fullWidth
                  ariaLabel={`关系 ${index + 1} 比较方式`}
                  value={rel.operator}
                  onChange={(operator) =>
                    onUpdate(index, { ...rel, operator: operator as TeamRelation['operator'] })
                  }
                  options={OPERATOR_OPTIONS}
                />
                <NumberInput
                  size="sm"
                  allowArbitraryStep
                  showSteppers={false}
                  ariaLabel={`关系 ${index + 1} 系数`}
                  value={rel.scale ?? 1}
                  onChange={(next) => onUpdate(index, { ...rel, scale: next || 1 })}
                />
                <NumberInput
                  size="sm"
                  allowArbitraryStep
                  showSteppers={false}
                  ariaLabel={`关系 ${index + 1} 偏移`}
                  value={rel.offset ?? 0}
                  onChange={(next) => onUpdate(index, { ...rel, offset: next ?? 0 })}
                />
                <IconButton
                  size="sm"
                  variant="secondary"
                  shape="default"
                  className="sc-rule-del"
                  label={`删除关系 ${index + 1}`}
                  customIcon="−"
                  onClick={() => onRemove(index)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
});
