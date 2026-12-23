/** @file 「御魂规则」2.0 双栏工作区：集成 SplitPane、实时命中预览与双模式 JSON 导入导出。 */
import { useMemo, useState } from 'react';
import { Button, MetricStrip, SplitPane } from '@zaiji/ui';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { useSoulRulePresets } from '../hooks/useSoulRulePresets';
import { analyzeWithRulePreset } from '../model/rule-preset-engine';
import type { SoulRulePreset } from '../model/rule-preset-types';
import { RuleJsonDialog } from './RuleJsonDialog';
import { RulePresetEditor } from './RulePresetEditor';
import { RulePresetSidebar } from './RulePresetSidebar';
import '../styles/rule-presets.css';

/** SoulScoringConfigPage 的输入契约：消费共享规则方案库 Hook 与可选角色快照。 */
interface SoulScoringConfigPageProps {
  readonly rulePresets: ReturnType<typeof useSoulRulePresets>;
  readonly snapshot?: AccountSnapshot | null;
}

/**
 * 渲染双栏可视化「御魂规则」页，支持草稿实时命中统计与追加/覆盖双模式导入导出。
 * @param props 共享规则方案库状态与当前角色快照。
 * @returns 双栏御魂规则工作区。
 */
export function SoulScoringConfigPage({
  rulePresets,
  snapshot = null,
}: SoulScoringConfigPageProps) {
  const [draftState, setDraftState] = useState<{ base: SoulRulePreset; draft: SoulRulePreset }>(
    () => ({
      base: rulePresets.activePreset,
      draft: structuredClone(rulePresets.activePreset),
    }),
  );
  const [feedback, setFeedback] = useState('');
  const [jsonMode, setJsonMode] = useState<'export' | 'import' | null>(null);

  if (draftState.base !== rulePresets.activePreset) {
    setDraftState({
      base: rulePresets.activePreset,
      draft: structuredClone(rulePresets.activePreset),
    });
  }

  const hitPreview = useMemo(
    () => (snapshot ? analyzeWithRulePreset(snapshot, draftState.draft).summary : null),
    [snapshot, draftState.draft],
  );

  async function handleSave(): Promise<void> {
    setFeedback('');
    const ok = await rulePresets.savePreset(draftState.draft);
    if (ok) setFeedback('御魂规则方案已保存并应用，返回「+15 满级整理」重新分析即可生效。');
  }

  async function handleCreate(): Promise<void> {
    setFeedback('');
    const created = await rulePresets.createPreset(`自定义档位 ${rulePresets.presets.length + 1}`);
    if (created) setFeedback(`已新建并启用「${created.name}」。`);
  }

  async function handleResetBuiltin(): Promise<void> {
    setFeedback('');
    const ok = await rulePresets.resetBuiltinPreset(draftState.draft.id);
    if (ok) setFeedback('已恢复该内置档位的默认配置。');
  }

  return (
    <div className="discard-workspace">
      <section className="discard-panel" aria-label="御魂规则工具栏">
        <div className="rule-workspace-bar">
          <div>
            <h2 className="section-title">御魂规则 · 可视化方案配置</h2>
            <p className="discard-help">
              内置高/中/低三档练度与 78
              套逐套式神流派规则；修改参数或流派开关后点击「保存并应用」生效。
            </p>
          </div>
          <div className="rule-workspace-actions">
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              disabled={rulePresets.saving}
              onClick={() => setJsonMode('import')}
            >
              导入 JSON
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              disabled={rulePresets.saving}
              onClick={() => setJsonMode('export')}
            >
              导出 JSON
            </Button>
            {draftState.draft.builtin && (
              <Button
                size="sm"
                variant="secondary"
                className="outline"
                disabled={rulePresets.saving}
                onClick={() => void handleResetBuiltin()}
              >
                恢复默认
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              className="primary"
              disabled={rulePresets.saving}
              loading={rulePresets.saving}
              onClick={() => void handleSave()}
            >
              {rulePresets.saving ? '正在保存…' : '保存并应用'}
            </Button>
          </div>
        </div>
        {rulePresets.error && <p role="alert">{rulePresets.error}</p>}
        {feedback && <p role="status">{feedback}</p>}
      </section>

      {hitPreview && (
        <section aria-label="规则草稿实时命中预览">
          <MetricStrip
            items={[
              {
                id: 'analyzed',
                label: '已评估 +15 御魂',
                value: hitPreview.totalAnalyzed,
                unit: '枚',
              },
              {
                id: 'keep',
                label: '当前草稿命中保留',
                value: hitPreview.keepCount + hitPreview.protectedCount,
                unit: '枚',
                deltaText: `保护 ${hitPreview.protectedCount}`,
                deltaTone: 'success',
              },
              {
                id: 'candidate',
                label: '待复核清理候选',
                value: hitPreview.candidateCount,
                unit: '枚',
                deltaTone: hitPreview.candidateCount > 0 ? 'warning' : 'neutral',
              },
            ]}
          />
        </section>
      )}

      <SplitPane
        preset="sidebar-240"
        className="rule-two-column"
        primary={
          <RulePresetSidebar
            presets={rulePresets.presets}
            activeId={rulePresets.activeId}
            busy={rulePresets.saving}
            onSelect={(id) => {
              setFeedback('');
              void rulePresets.selectPreset(id);
            }}
            onCreateFromActive={() => void handleCreate()}
            onDuplicate={(id) => {
              setFeedback('');
              void rulePresets.duplicatePreset(id);
            }}
            onRename={rulePresets.renamePreset}
            onDelete={rulePresets.deletePreset}
          />
        }
        secondary={
          <RulePresetEditor
            draft={draftState.draft}
            disabled={rulePresets.saving}
            onChange={(next) => {
              setDraftState((prev) => ({ ...prev, draft: next }));
              setFeedback('草稿已修改，点击「保存并应用」后生效。');
            }}
          />
        }
      />

      {jsonMode && (
        <RuleJsonDialog
          mode={jsonMode}
          exportText={rulePresets.exportPresetJson(draftState.draft.id)}
          exportFileName={draftState.draft.name || 'zaiji-soul-rule'}
          onPreviewImport={rulePresets.previewImportJson}
          onCommitImport={(preset, mergeMode) =>
            rulePresets.commitImportPreset(preset, true, mergeMode)
          }
          onClose={() => setJsonMode(null)}
        />
      )}
    </div>
  );
}
