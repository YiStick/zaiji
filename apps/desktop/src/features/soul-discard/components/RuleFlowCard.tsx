/** @file 单条式神需求流派紧凑卡片：展示流派名、L1/L2 层级、代表式神、号位摘要、有效副属性与启停开关。 */
import { Button, Switch } from '@zaiji/ui';
import { SOUL_ATTR_LABELS, type SoulRuleGroup } from '../model/rule-preset-types';
import { formatSlotMainSummary } from './rule-ui-format';
import '../styles/rule-flow-cards.css';

/** RuleFlowCard 的输入与操作契约。 */
interface RuleFlowCardProps {
  readonly setName: string;
  readonly group: SoulRuleGroup;
  readonly disabled: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onEdit: () => void;
}

/** 收集单条规则组去重后的有效副属性中文标签。@param group 规则组。@returns 副属性标签数组。 */
function effectiveAttrLabels(group: SoulRuleGroup): string[] {
  const keys = [...new Set([...group.coreSubstats, ...group.generalSubstats])];
  return keys.map((key) => SOUL_ATTR_LABELS[key] ?? key);
}

/**
 * 渲染当前御魂套装下的单条式神需求流派卡片，支持行内开关启停与点击打开精细编辑弹框。
 * @param props 套装名、规则组、禁用态与操作回调。
 * @returns 紧凑流派卡片。
 */
export function RuleFlowCard({ setName, group, disabled, onToggle, onEdit }: RuleFlowCardProps) {
  return (
    <article
      className={`rule-flow-card${group.enabled ? '' : ' rule-flow-card--disabled'}`}
      aria-label={`${setName} ${group.name}`}
    >
      <header className="rule-flow-head">
        <div className="rule-flow-title">
          <strong>
            {group.archetype ? `${group.archetype} ` : ''}
            {group.name}
          </strong>
          {group.ruleTier && <span className="rule-tier-tag">{group.ruleTier}</span>}
        </div>
        <div className="rule-flow-controls">
          <Switch
            checked={group.enabled}
            disabled={disabled}
            ariaLabel={`启用 ${group.name}`}
            onChange={onToggle}
          />
          <Button
            size="xs"
            variant="secondary"
            className="rule-mini-btn"
            disabled={disabled}
            onClick={onEdit}
          >
            编辑
          </Button>
        </div>
      </header>

      {group.heroes && group.heroes.length > 0 && (
        <div className="rule-hero-row" aria-label="代表式神">
          {group.heroes.map((hero) => (
            <span key={hero} className="rule-hero-chip">
              {hero}
            </span>
          ))}
        </div>
      )}

      <p className="rule-flow-slots">号位主属性：{formatSlotMainSummary(group.slotMainPairs)}</p>

      <div className="rule-stat-chips" aria-label="有效副属性">
        {effectiveAttrLabels(group).map((label) => (
          <span key={label} className="rule-stat-chip">
            {label}
          </span>
        ))}
      </div>
    </article>
  );
}
