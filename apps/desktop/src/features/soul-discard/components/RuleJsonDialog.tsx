/** @file 御魂规则方案 JSON 导出与双格式导入弹框（支持合并追加与覆盖替换策略）。 */
import { useState } from 'react';
import type { RuleImportMergeMode } from '@zaiji/game-assets';
import { Button, Dialog, Textarea } from '@zaiji/ui';
import type { RulePresetImportPreview } from '../model/rule-preset-json';
import type { SoulRulePreset } from '../model/rule-preset-types';
import { RuleJsonImportBody } from './RuleJsonImportBody';

/** RuleJsonDialog 的输入与操作契约。 */
interface RuleJsonDialogProps {
  /** 弹框模式：导出当前方案或导入 JSON 方案。 */
  readonly mode: 'export' | 'import';
  /** 导出模式下的格式化 JSON 文本与建议文件名。 */
  readonly exportText: string;
  readonly exportFileName: string;
  /** 导入模式下的预校验函数与确认提交函数（默认 append 安全追加）。 */
  readonly onPreviewImport: (rawText: string) => RulePresetImportPreview;
  readonly onCommitImport: (
    preset: SoulRulePreset,
    mergeMode?: RuleImportMergeMode,
  ) => Promise<SoulRulePreset | null>;
  readonly onClose: () => void;
}

/**
 * 展示 JSON 导出复制/下载，或导入粘贴/上传、合并策略选择与预校验确认弹框。
 * @param props 模式、导出文本及导入校验提交回调。
 * @returns 不透明模态弹框。
 */
export function RuleJsonDialog({
  mode,
  exportText,
  exportFileName,
  onPreviewImport,
  onCommitImport,
  onClose,
}: RuleJsonDialogProps) {
  const [rawInput, setRawInput] = useState('');
  const [mergeMode, setMergeMode] = useState<RuleImportMergeMode>('append');
  const [preview, setPreview] = useState<RulePresetImportPreview | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function copyExport(): Promise<void> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('剪贴板不可用');
      await navigator.clipboard.writeText(exportText);
      setFeedback('已复制规则方案 JSON 到剪贴板。');
    } catch {
      setError('复制失败，请手动全选下方 JSON 复制。');
    }
  }

  function downloadExport(): void {
    const blob = new Blob([exportText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exportFileName}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setFeedback('已开始下载规则方案 JSON 文件。');
  }

  const MAX_RULE_JSON_BYTES = 4 * 1024 * 1024;

  async function handleFileUpload(files: readonly File[]): Promise<void> {
    const file = files[0];
    if (!file) return;
    if (file.size > MAX_RULE_JSON_BYTES) {
      setPreview(null);
      setError('规则 JSON 文件不能超过 4 MB。');
      return;
    }
    try {
      const text = await file.text();
      setRawInput(text);
      runPreview(text);
    } catch (reason) {
      setPreview(null);
      setError(`读取规则文件失败：${reason instanceof Error ? reason.message : String(reason)}`);
    }
  }

  function runPreview(text: string): void {
    setError('');
    setFeedback('');
    if (text.length > MAX_RULE_JSON_BYTES || new Blob([text]).size > MAX_RULE_JSON_BYTES) {
      setPreview(null);
      setError('规则 JSON 内容不能超过 4 MB。');
      return;
    }
    try {
      setPreview(onPreviewImport(text));
    } catch (reason) {
      setPreview(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function confirmImport(): Promise<void> {
    if (!preview) return;
    setBusy(true);
    setError('');
    const saved = await onCommitImport(preview.preset, mergeMode);
    setBusy(false);
    if (saved) onClose();
    else setError('导入保存失败，请重试。');
  }

  return (
    <Dialog
      open
      title={mode === 'export' ? '导出御魂规则 JSON' : '导入御魂规则 JSON'}
      size="xl"
      closable={!busy}
      closeLabel="关闭"
      onClose={onClose}
      footer={
        mode === 'export' ? (
          <>
            <Button size="sm" variant="secondary" className="outline" onClick={downloadExport}>
              下载 .json 文件
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="primary"
              onClick={() => void copyExport()}
            >
              一键复制 JSON
            </Button>
          </>
        ) : (
          <>
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              disabled={!rawInput.trim() || busy}
              onClick={() => runPreview(rawInput)}
            >
              校验并预览
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="primary"
              disabled={!preview || busy}
              loading={busy}
              onClick={() => void confirmImport()}
            >
              {busy ? '正在导入…' : '确认导入并启用'}
            </Button>
          </>
        )
      }
    >
      {mode === 'export' ? (
        <>
          <p className="discard-help">
            导出格式为崽记标准 JSON（zaiji-soul-rule-preset v2，同时兼容导入旧版
            v1），可随时备份或分享。
          </p>
          <Textarea
            className="rule-json-textarea"
            aria-label="导出的规则 JSON"
            readOnly
            value={exportText}
          />
        </>
      ) : (
        <RuleJsonImportBody
          mergeMode={mergeMode}
          rawInput={rawInput}
          preview={preview}
          onMergeModeChange={setMergeMode}
          onFiles={(files) => void handleFileUpload(files)}
          onRawInputChange={(next) => {
            setRawInput(next);
            setPreview(null);
          }}
        />
      )}
      {feedback && <p role="status">{feedback}</p>}
      {error && (
        <p role="alert" className="rule-dialog-error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
