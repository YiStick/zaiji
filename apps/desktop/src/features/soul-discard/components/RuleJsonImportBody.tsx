/** @file 御魂规则 JSON 导入表单区：合并策略切换、本地 .json 文件选择、粘贴框与预校验摘要。 */
import type { RuleImportMergeMode } from '@zaiji/game-assets';
import { FileTrigger, SegmentedControl, Textarea } from '@zaiji/ui';
import type { RulePresetImportPreview } from '../model/rule-preset-json';

/** RuleJsonImportBody 的输入与回调契约。 */
interface RuleJsonImportBodyProps {
  readonly mergeMode: RuleImportMergeMode;
  readonly rawInput: string;
  readonly preview: RulePresetImportPreview | null;
  readonly onMergeModeChange: (mode: RuleImportMergeMode) => void;
  readonly onFiles: (files: readonly File[]) => void;
  readonly onRawInputChange: (next: string) => void;
}

/**
 * 渲染规则 JSON 导入模式的合并策略、文件上传、粘贴文本域及预校验结果。
 * @param props 合并模式、草稿文本、预校验结果及变更回调。
 * @returns 导入表单主体内容。
 */
export function RuleJsonImportBody({
  mergeMode,
  rawInput,
  preview,
  onMergeModeChange,
  onFiles,
  onRawInputChange,
}: RuleJsonImportBodyProps) {
  return (
    <>
      <p className="discard-help">
        同时支持导入崽记标准 JSON 与平安志 <code>yys-rule-preset</code>{' '}
        JSON；默认新建追加不覆盖既有档位，也可显式选择覆盖当前档位。
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <SegmentedControl<RuleImportMergeMode>
          ariaLabel="规则导入合并策略"
          value={mergeMode}
          onChange={onMergeModeChange}
          options={[
            { value: 'append', label: '合并追加新档位' },
            { value: 'replace', label: '覆盖当前档位' },
          ]}
        />
        <FileTrigger
          size="sm"
          variant="secondary"
          accept=".json,application/json"
          ariaLabel="选择本地 .json 文件"
          onFiles={onFiles}
        >
          选择本地 .json 文件
        </FileTrigger>
      </div>
      <Textarea
        className="rule-json-textarea"
        aria-label="粘贴规则 JSON"
        placeholder="在此粘贴崽记或平安志导出的 JSON 规则内容…"
        value={rawInput}
        onChange={(event) => onRawInputChange(event.target.value)}
      />
      {preview && (
        <div className="discard-panel" role="status">
          <strong>
            校验通过 · 来源：
            {preview.sourceFormat === 'yys-rule-preset' ? '平安志规则格式' : '崽记规则格式'}
          </strong>
          <p>
            方案名：{preview.summary.name} · 共 {preview.summary.groupCount} 个规则组 · 覆盖{' '}
            {preview.summary.setCount} 套御魂
          </p>
          {preview.summary.warnings.length > 0 && (
            <p className="discard-help">{preview.summary.warnings.join('；')}</p>
          )}
        </div>
      )}
    </>
  );
}
