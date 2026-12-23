/**
 * @file 模式 B 顶部紧凑命令条与一图流预览水印控制条，负责切换阵容、档位与编辑/预览态。
 */
import { memo } from 'react';
import { Button, ChoiceMenu, Input, Slider } from '@zaiji/ui';
import type { LineupDocument, LineupVariant } from '../model/lineup-types';

/** 沉浸模式命令条入参。 */
interface LineupImmersiveCommandBarProps {
  /** 全部本地阵容、当前文档与档位。 */
  readonly documents: readonly LineupDocument[];
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  /** 预览态开关与水印设置。 */
  readonly previewMode: boolean;
  readonly watermark: string;
  readonly wmOpacity: number;
  /** 交互回调。 */
  readonly onSelectDoc: (docId: string) => void;
  readonly onNewDoc: () => void;
  readonly onSelectVariant: (variantId: string) => void;
  readonly onAddVariant: () => void;
  readonly onOpenCodeModal: (tab: 'read' | 'generate') => void;
  readonly onOpenImportModal: (tab: 'presets' | 'recommendations') => void;
  readonly onOpenExportModal: () => void;
  readonly onTogglePreview: (next: boolean) => void;
  readonly onChangeWatermark: (text: string) => void;
  readonly onChangeWmOpacity: (opacity: number) => void;
}

/**
 * 渲染沉浸一图流模式顶部的阵容下拉、档位页签、编辑/预览开关及预览水印栏。
 * @param props 当前阵容及工具条动作。
 * @returns 顶部命令条组。
 */
export const LineupImmersiveCommandBar = memo(function LineupImmersiveCommandBar({
  documents,
  doc,
  variant,
  previewMode,
  watermark,
  wmOpacity,
  onSelectDoc,
  onNewDoc,
  onSelectVariant,
  onAddVariant,
  onOpenCodeModal,
  onOpenImportModal,
  onOpenExportModal,
  onTogglePreview,
  onChangeWatermark,
  onChangeWmOpacity,
}: LineupImmersiveCommandBarProps) {
  return (
    <>
      <section className="lc-panel lc-cmd-bar" aria-label="沉浸模式快捷命令栏">
        <div className="lc-cmd-left">
          <ChoiceMenu
            size="sm"
            className="lc-lineup-select"
            ariaLabel="切换本地阵容"
            value={doc.id}
            options={documents.map((item) => ({
              value: item.id,
              label: item.title || '未命名阵容',
            }))}
            onChange={onSelectDoc}
          />
          {!previewMode && (
            <Button size="sm" variant="secondary" onClick={onNewDoc}>
              + 新建
            </Button>
          )}
          <div className="lc-variant-tabs" role="tablist" aria-label="多配档位切换">
            {doc.variants.map((item) => (
              <Button
                key={item.id}
                size="xs"
                variant="ghost"
                role="tab"
                aria-selected={item.id === variant.id}
                className={`lc-variant-pill${item.id === variant.id ? ' is-active' : ''}`}
                onClick={() => onSelectVariant(item.id)}
              >
                {item.name}
              </Button>
            ))}
            {!previewMode && (
              <Button size="sm" variant="ghost" onClick={onAddVariant}>
                + 档位
              </Button>
            )}
          </div>
        </div>
        <div className="lc-cmd-right">
          {!previewMode && (
            <>
              <Button size="sm" variant="secondary" onClick={() => onOpenCodeModal('read')}>
                读取阵容码
              </Button>
              <Button size="sm" variant="primary" onClick={() => onOpenCodeModal('generate')}>
                生成阵容码
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onOpenImportModal('presets')}>
                导入预设/推荐
              </Button>
            </>
          )}
          <div className="lc-mode-switch" role="group" aria-label="切换画布编辑态与一图流预览态">
            <Button
              size="xs"
              variant="ghost"
              active={!previewMode}
              className={`lc-mode-btn${!previewMode ? ' is-active' : ''}`}
              onClick={() => onTogglePreview(false)}
            >
              编辑态
            </Button>
            <Button
              size="xs"
              variant="ghost"
              active={previewMode}
              className={`lc-mode-btn${previewMode ? ' is-active' : ''}`}
              onClick={() => onTogglePreview(true)}
            >
              一图流预览态
            </Button>
          </div>
        </div>
      </section>

      {previewMode && (
        <section className="lc-preview-bar" aria-label="一图流预览水印控制条">
          <div className="lc-cmd-left">
            <label className="lc-check-label">
              斜向水印
              <Input
                type="text"
                controlSize="sm"
                aria-label="预览水印文案"
                value={watermark}
                onChange={(event) => onChangeWatermark(event.target.value)}
              />
            </label>
            <div className="lc-check-label lc-tabular">
              <span>透明度 {wmOpacity}%</span>
              <Slider
                ariaLabel="预览水印透明度"
                min={0}
                max={20}
                showValue={false}
                value={wmOpacity}
                onChange={onChangeWmOpacity}
              />
            </div>
          </div>
          <div className="lc-cmd-right">
            <Button size="sm" variant="secondary" onClick={() => onTogglePreview(false)}>
              返回编辑态
            </Button>
            <Button size="sm" variant="primary" onClick={onOpenExportModal}>
              导出高清攻略 PNG
            </Button>
          </div>
        </section>
      )}
    </>
  );
});
