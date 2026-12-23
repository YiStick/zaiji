/** @file 御魂规则右侧主编辑区：串联顶部 5 项核心判定参数与底部 78 套双视图（按御魂套装 / 按式神流派）。 */
import { useState } from 'react';
import { Button, Input } from '@zaiji/ui';
import { createEmptyRuleGroup } from '../model/rule-preset-builtins';
import type { SoulArchetypeCode, SoulRuleGroup, SoulRulePreset } from '../model/rule-preset-types';
import { RuleArchetypeBrowser } from './RuleArchetypeBrowser';
import { RuleGroupEditDialog } from './RuleGroupEditDialog';
import { RulePolicyPanel } from './RulePolicyPanel';
import { RuleSetBrowser } from './RuleSetBrowser';
import '../styles/rule-group-editor.css';

/** 双视图切换模式：默认按御魂套装，支持切换按式神流派。 */
type BrowserViewMode = 'by-set' | 'by-archetype';

/** RulePresetEditor 的输入与回调契约。 */
interface RulePresetEditorProps {
  readonly draft: SoulRulePreset;
  readonly disabled: boolean;
  readonly onChange: (next: SoulRulePreset) => void;
}

/**
 * 渲染当前档位的核心判定参数条，以及支持联合检索的 78 套御魂 / 14 大式神流派双视图编辑器。
 * @param props 方案草稿、禁用态与草稿更新回调。
 * @returns 右侧编辑工作区。
 */
export function RulePresetEditor({ draft, disabled, onChange }: RulePresetEditorProps) {
  const [viewMode, setViewMode] = useState<BrowserViewMode>('by-set');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSet, setSelectedSet] = useState('招财猫');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);

  const editingGroup = editingGroupId
    ? (draft.groups.find((group) => group.id === editingGroupId) ?? null)
    : null;

  /** 按编号替换单条规则组。@param next 新规则组。@returns 无返回值。 */
  function updateGroup(next: SoulRuleGroup): void {
    onChange({
      ...draft,
      groups: draft.groups.map((item) => (item.id === next.id ? next : item)),
    });
  }

  /** 切换单条规则组启停态。@param groupId 规则编号。@param enabled 是否启用。@returns 无返回值。 */
  function toggleGroup(groupId: string, enabled: boolean): void {
    onChange({
      ...draft,
      groups: draft.groups.map((item) => (item.id === groupId ? { ...item, enabled } : item)),
    });
  }

  /** 按式神流派代码批量启停关联规则组。@param code 流派代码。@param enabled 是否启用。@returns 无返回值。 */
  function batchToggleArchetype(code: SoulArchetypeCode, enabled: boolean): void {
    onChange({
      ...draft,
      groups: draft.groups.map((item) => (item.archetype === code ? { ...item, enabled } : item)),
    });
  }

  /** 为指定御魂套装新增一条流派规则并打开编辑弹框。@param setName 套装名。@returns 无返回值。 */
  function addGroupForSet(setName: string): void {
    const created = createEmptyRuleGroup(undefined, [setName]);
    created.name = `${setName} · 自定义流派`;
    onChange({ ...draft, groups: [created, ...draft.groups] });
    setEditingGroupId(created.id);
  }

  /** 复制指定规则组并打开副本编辑。@param group 源规则组。@returns 无返回值。 */
  function duplicateGroup(group: SoulRuleGroup): void {
    const copy: SoulRuleGroup = {
      ...structuredClone(group),
      id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${group.name}（副本）`,
    };
    onChange({ ...draft, groups: [copy, ...draft.groups] });
  }

  /** 删除指定规则组。@param groupId 规则编号。@returns 无返回值。 */
  function deleteGroup(groupId: string): void {
    onChange({ ...draft, groups: draft.groups.filter((item) => item.id !== groupId) });
  }

  return (
    <div className="rule-editor-main">
      <RulePolicyPanel draft={draft} disabled={disabled} onChange={onChange} />

      <section className="discard-panel rule-browser-panel" aria-label="逐套有效属性规则">
        <div className="rule-browser-head">
          <h3 className="section-title">逐套有效属性规则（共 78 套）</h3>

          <div className="rule-browser-tools">
            <div className="rule-view-switch" role="group" aria-label="切换规则视图">
              <Button
                size="sm"
                variant="ghost"
                className={`rule-view-btn${viewMode === 'by-set' ? ' active' : ''}`}
                active={viewMode === 'by-set'}
                onClick={() => setViewMode('by-set')}
              >
                按御魂套装
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className={`rule-view-btn${viewMode === 'by-archetype' ? ' active' : ''}`}
                active={viewMode === 'by-archetype'}
                onClick={() => setViewMode('by-archetype')}
              >
                按式神流派
              </Button>
            </div>

            <Input
              controlSize="sm"
              type="search"
              className="rule-unified-search"
              aria-label="搜索御魂名、流派或式神名"
              placeholder="搜索御魂名或式神名（如 招财猫 / 不见岳 / 不知火）…"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
        </div>

        {viewMode === 'by-set' ? (
          <RuleSetBrowser
            groups={draft.groups}
            searchQuery={searchQuery}
            selectedSet={selectedSet}
            disabled={disabled}
            onSelectSet={setSelectedSet}
            onToggleGroup={toggleGroup}
            onEditGroup={setEditingGroupId}
            onAddGroupForSet={addGroupForSet}
          />
        ) : (
          <RuleArchetypeBrowser
            groups={draft.groups}
            searchQuery={searchQuery}
            disabled={disabled}
            onBatchToggleArchetype={batchToggleArchetype}
            onJumpToSet={(setName) => {
              setSelectedSet(setName);
              setViewMode('by-set');
            }}
          />
        )}
      </section>

      {editingGroup && (
        <RuleGroupEditDialog
          group={editingGroup}
          disabled={disabled}
          onChange={updateGroup}
          onDuplicate={() => duplicateGroup(editingGroup)}
          onDelete={() => deleteGroup(editingGroup.id)}
          onClose={() => setEditingGroupId(null)}
        />
      )}
    </div>
  );
}
