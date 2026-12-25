/** @file 单条流派规则精细编辑模态框：编辑流派归属、代表式神、适用套装、号位主属性、固有属性与有效/排除副属性。 */
import { Button, Checkbox, ChoiceMenu, Dialog, Input, type ChoiceOption } from '@zaiji/ui';
import { SOUL_ARCHETYPES } from '../model/soul-archetypes';
import type { SoulArchetypeCode, SoulRuleGroup } from '../model/rule-preset-types';
import { RuleGroupConditions } from './RuleGroupConditions';
import { SoulSetIconGrid } from './SoulSetIconGrid';

/** 式神流派下拉选项列表。 */
const ARCHETYPE_OPTIONS: readonly ChoiceOption<SoulArchetypeCode>[] = SOUL_ARCHETYPES.map(
  (item) => ({ value: item.code, label: item.shortLabel }),
);

/** RuleGroupEditDialog 的输入与操作契约。 */
interface RuleGroupEditDialogProps {
  readonly group: SoulRuleGroup;
  readonly disabled: boolean;
  readonly onChange: (next: SoulRuleGroup) => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}

/** 将中文顿号/逗号分隔的式神文本解析为干净数组。@param raw 输入字符串。@returns 式神名数组。 */
function parseHeroes(raw: string): string[] {
  return raw
    .split(/[,，、/\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 弹出不透明 DetailDialog 精细编辑单条式神流派规则，避免主页面展开数百条冗长表单。
 * @param props 规则组对象、禁用态与增删改关闭回调。
 * @returns 规则精细编辑模态框。
 */
export function RuleGroupEditDialog({
  group,
  disabled,
  onChange,
  onDuplicate,
  onDelete,
  onClose,
}: RuleGroupEditDialogProps) {
  return (
    <Dialog
      open
      title={`编辑流派规则 · ${group.name}`}
      size="xl"
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <>
          <Button
            size="sm"
            variant="secondary"
            className="outline"
            disabled={disabled}
            onClick={() => {
              onDuplicate();
              onClose();
            }}
          >
            复制规则
          </Button>
          <Button
            size="sm"
            variant="danger"
            className="outline"
            disabled={disabled}
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            删除规则
          </Button>
          <Button size="sm" variant="primary" className="primary" onClick={onClose}>
            完成编辑
          </Button>
        </>
      }
    >
      <div className="rule-group-body">
        <div className="rule-policy-grid">
          <div className="rule-field-stack">
            <span>流派规则名称</span>
            <Input
              controlSize="sm"
              type="text"
              aria-label="流派规则名称"
              disabled={disabled}
              value={group.name}
              onChange={(event) => onChange({ ...group, name: event.target.value })}
            />
          </div>
          <div className="rule-field-stack">
            <span>所属式神流派（A1–A14）</span>
            <ChoiceMenu<SoulArchetypeCode>
              size="sm"
              fullWidth
              ariaLabel="所属式神流派（A1–A14）"
              disabled={disabled}
              value={group.archetype ?? 'A1'}
              options={ARCHETYPE_OPTIONS}
              onChange={(archetype) => onChange({ ...group, archetype })}
            />
          </div>
          <div className="rule-field-stack">
            <span>代表式神（空格或顿号分隔）</span>
            <Input
              controlSize="sm"
              type="text"
              aria-label="代表式神（空格或顿号分隔）"
              disabled={disabled}
              placeholder="如：SP阎魔、帝释天、孟婆"
              value={(group.heroes ?? []).join('、')}
              onChange={(event) => onChange({ ...group, heroes: parseHeroes(event.target.value) })}
            />
          </div>
          <Checkbox
            className="discard-check"
            checked={group.extremeSingleAttr}
            disabled={disabled}
            onChange={(extremeSingleAttr) => onChange({ ...group, extremeSingleAttr })}
            label="单属性极限流派（仅单条核心生效）"
          />
        </div>

        <div className="rule-field-stack">
          <span className="discard-meta">用途说明</span>
          <Input
            controlSize="sm"
            type="text"
            aria-label="用途说明"
            disabled={disabled}
            placeholder="说明该流派适用的式神或副本用途…"
            value={group.description}
            onChange={(event) => onChange({ ...group, description: event.target.value })}
          />
        </div>

        <div>
          <p className="discard-meta">
            适用御魂套装（不勾选代表全 78 套通用；已选 {group.setNames.length} 套）
          </p>
          <SoulSetIconGrid
            selected={group.setNames}
            disabled={disabled}
            onChange={(setNames) => onChange({ ...group, setNames })}
          />
        </div>

        <RuleGroupConditions group={group} disabled={disabled} onChange={onChange} />
      </div>
    </Dialog>
  );
}
