/** @file 御魂整理条件流卡片 RuleFlowCard 与积木式可视化编辑器 RuleFlowEditor。 */
import { Badge, Button, Card, SegmentedControl, Switch } from "@zaiji/ui";

/** 规则包导入合并策略：默认 append 追加合并以防误删原有规则。 */
export type RuleImportMergeMode = "append" | "replace";

/** 单条御魂弃置/保留条件流规则契约。 */
export interface SoulDiscardRuleItem {
  readonly id: string;
  readonly name: string;
  readonly action: "keep" | "discard";
  readonly logic: "AND" | "OR";
  readonly conditions: readonly string[];
  readonly enabled: boolean;
  readonly hitCount?: number;
}

/** RuleFlowCard 组件属性。 */
export interface RuleFlowCardProps {
  readonly rule: SoulDiscardRuleItem;
  readonly onToggleEnabled?: (id: string, enabled: boolean) => void;
  readonly onToggleLogic?: (id: string, nextLogic: "AND" | "OR") => void;
}

/** 渲染单张带命中预览与逻辑门切换的御魂规则积木卡。 */
export function RuleFlowCard({
  rule,
  onToggleEnabled,
  onToggleLogic,
}: RuleFlowCardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Badge tone={rule.action === "keep" ? "success" : "danger"}>
            {rule.action === "keep" ? "保护" : "弃置"}
          </Badge>
          <span style={{ fontWeight: 600 }}>{rule.name}</span>
        </div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {rule.hitCount !== undefined && (
            <Badge tone="info">命中 {rule.hitCount} 枚</Badge>
          )}
          <Switch
            checked={rule.enabled}
            onChange={(next) => onToggleEnabled?.(rule.id, next)}
            ariaLabel={`启用规则 ${rule.name}`}
          />
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            onToggleLogic?.(rule.id, rule.logic === "AND" ? "OR" : "AND")
          }
        >
          逻辑：{rule.logic}
        </Button>
        {rule.conditions.map((cond, idx) => (
          <Badge key={idx} tone="neutral">
            {cond}
          </Badge>
        ))}
      </div>
    </Card>
  );
}

/** RuleFlowEditor 组件属性。 */
export interface RuleFlowEditorProps {
  readonly rules: readonly SoulDiscardRuleItem[];
  readonly importMode?: RuleImportMergeMode;
  readonly onImportModeChange?: (mode: RuleImportMergeMode) => void;
  readonly onToggleEnabled?: (id: string, enabled: boolean) => void;
  readonly onToggleLogic?: (id: string, nextLogic: "AND" | "OR") => void;
  readonly onExportJson?: () => void;
}

/** 渲染支持合并追加/覆盖替换保护机制的可视化规则流工作区。 */
export function RuleFlowEditor({
  rules,
  importMode = "append",
  onImportModeChange,
  onToggleEnabled,
  onToggleLogic,
  onExportJson,
}: RuleFlowEditorProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <SegmentedControl
          ariaLabel="规则包导入模式"
          value={importMode}
          onChange={(m) => onImportModeChange?.(m)}
          options={[
            { value: "append", label: "合并追加（默认安全）" },
            { value: "replace", label: "覆盖替换" },
          ]}
        />
        {onExportJson && (
          <Button size="sm" variant="secondary" onClick={onExportJson}>
            导出规则 JSON
          </Button>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rules.map((r) => (
          <RuleFlowCard
            key={r.id}
            rule={r}
            onToggleEnabled={onToggleEnabled}
            onToggleLogic={onToggleLogic}
          />
        ))}
      </div>
    </div>
  );
}
