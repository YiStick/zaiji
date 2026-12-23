/**
 * @file 官方阵容码读写弹窗外壳（复用 @zaiji/ui Dialog），负责页签切换并组合读取与生成子视图。
 */
import { memo, useState } from 'react';
import { Button, Dialog } from '@zaiji/ui';
import type { LineupDocument, LineupVariant } from '../model/lineup-types';
import { LineupCodeGenerateTab } from './LineupCodeGenerateTab';
import { LineupCodeReadTab } from './LineupCodeReadTab';

/** 官方阵容码弹窗入参。 */
interface LineupCodeDialogProps {
  /** 初始打开的页签（读取或生成）。 */
  readonly initialTab: 'read' | 'generate';
  /** 当前文档、档位与本地库文档列表（用于短码反查）。 */
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  readonly localDocuments: readonly LineupDocument[];
  /** 导入解析所得完整文档、绑定短码、复制文本及关闭弹窗回调。 */
  readonly onImportDocument: (doc: LineupDocument, notice?: string) => void;
  readonly onBindShortCode: (shortCode: string) => void;
  readonly onCopyText: (text: string, label: string) => void;
  readonly onClose: () => void;
}

/**
 * 渲染官方阵容码读取与生成弹窗。
 * @param props 初始页签、当前阵容与读写回调。
 * @returns 模态详情弹窗。
 */
export const LineupCodeDialog = memo(function LineupCodeDialog({
  initialTab,
  doc,
  variant,
  localDocuments,
  onImportDocument,
  onBindShortCode,
  onCopyText,
  onClose,
}: LineupCodeDialogProps) {
  /** activeTab 控制读取与生成页签切换。 */
  const [activeTab, setActiveTab] = useState<'read' | 'generate'>(initialTab);

  return (
    <Dialog
      open
      title="阵容码读取与生成（二维码 · |TA| 文字码）"
      onClose={onClose}
      closeLabel="关闭"
      size="xl"
      className="lc-dialog"
    >
      <div className="lc-dialog-stack">
        <div className="lc-tab-bar" role="tablist">
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={activeTab === 'read'}
            className={`lc-tab-pill${activeTab === 'read' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('read')}
          >
            读取 / 导入阵容码
          </Button>
          <Button
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={activeTab === 'generate'}
            className={`lc-tab-pill${activeTab === 'generate' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('generate')}
          >
            实时生成与字段对照
          </Button>
        </div>

        {activeTab === 'read' ? (
          <LineupCodeReadTab
            localDocuments={localDocuments}
            onImportDocument={onImportDocument}
            onBindShortCode={onBindShortCode}
            onCopyText={onCopyText}
            onClose={onClose}
          />
        ) : (
          <LineupCodeGenerateTab
            doc={doc}
            variant={variant}
            onBindShortCode={onBindShortCode}
            onCopyText={onCopyText}
          />
        )}
      </div>
    </Dialog>
  );
});
