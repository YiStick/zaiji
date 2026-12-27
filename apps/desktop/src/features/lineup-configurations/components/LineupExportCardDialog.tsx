/**
 * @file 一图流高清攻略 PNG 导出弹窗（复用 @zaiji/ui Dialog）：Canvas 2D 实时预览、保存目录配置与导出完整路径反馈。
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, Input, Slider } from '@zaiji/ui';
import { useLineupExportSave } from '../hooks/useLineupExportSave';
import { encodeTaLongCode } from '../model/lineup-code';
import type { LineupDocument, LineupVariant, SpeedOrderItem } from '../model/lineup-types';
import '../styles/lc-export-dialog.css';
import { renderGuideCardCanvas } from '../utils/lineup-export-canvas';
import type { ExportCardOptions } from '../utils/lineup-export-canvas';
import { LineupExportLocationPanel } from './LineupExportLocationPanel';

/** 一图流导出弹窗入参。 */
interface LineupExportCardDialogProps {
  /** 当前阵容文档、档位、自动配速链及当前主题。 */
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  readonly speedOrder: readonly SpeedOrderItem[];
  readonly theme: string;
  /** 下载完成提示及关闭回调。 */
  readonly onExported: (message: string) => void;
  readonly onClose: () => void;
}

/**
 * 渲染 Canvas 2D 高清单张攻略一图流预览、保存目录设置与导出反馈弹窗。
 * @param props 阵容、主题与回调。
 * @returns 模态详情弹窗。
 */
export const LineupExportCardDialog = memo(function LineupExportCardDialog({
  doc,
  variant,
  speedOrder,
  theme,
  onExported,
  onClose,
}: LineupExportCardDialogProps) {
  /** canvasRef 指向实时 2x 攻略图画布；options 控制各分区开关与水印参数。 */
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [options, setOptions] = useState<ExportCardOptions>({
    showSpeed: true,
    showFlow: true,
    showCodes: true,
    watermark: `崽记 · ${doc.author || '自建攻略'}`,
    watermarkOpacity: 10,
  });
  const [rendering, setRendering] = useState(true);
  const save = useLineupExportSave(onExported);
  const taCode = useMemo(() => {
    try {
      return encodeTaLongCode(doc, variant.id).code;
    } catch {
      return '';
    }
  }, [doc, variant.id]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const controller = new AbortController();
    setRendering(true);
    void Promise.resolve(
      renderGuideCardCanvas(
        canvas,
        doc,
        variant,
        speedOrder,
        taCode,
        theme,
        options,
        controller.signal,
      ),
    )
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setRendering(false);
      });
    return () => {
      controller.abort();
    };
  }, [doc, variant, speedOrder, taCode, theme, options]);

  return (
    <Dialog
      open
      title="导出攻略一图流 PNG（自定义水印 · 主题同步 · 含游戏阵容二维码贴片）"
      onClose={onClose}
      closeLabel="关闭"
      size="xl"
      className="lc-dialog"
      footer={
        <>
          <Button size="sm" variant="secondary" onClick={onClose}>
            返回编辑
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={save.saving}
            aria-busy={save.saving || rendering}
            onClick={() => void save.exportCanvas(canvasRef.current, doc.title)}
          >
            {save.saving ? '正在保存…' : '下载高清攻略 PNG'}
          </Button>
        </>
      }
    >
      <div className="lc-dialog-stack">
        <div className="lc-export-controls">
          <Checkbox
            className="lc-check-label"
            checked={options.showSpeed}
            label="包含配速链"
            onChange={(checked) => setOptions((prev) => ({ ...prev, showSpeed: checked }))}
          />
          <Checkbox
            className="lc-check-label"
            checked={options.showFlow}
            label="包含操作流程"
            onChange={(checked) => setOptions((prev) => ({ ...prev, showFlow: checked }))}
          />
          <Checkbox
            className="lc-check-label"
            checked={options.showCodes}
            label="附带阵容码与二维码"
            onChange={(checked) => setOptions((prev) => ({ ...prev, showCodes: checked }))}
          />
          <label className="lc-check-label">
            水印文案
            <Input
              type="text"
              controlSize="sm"
              aria-label="防盗水印文案"
              value={options.watermark}
              onChange={(event) =>
                setOptions((prev) => ({ ...prev, watermark: event.target.value }))
              }
            />
          </label>
          <div className="lc-check-label lc-tabular">
            <span>透明度 {options.watermarkOpacity}%</span>
            <Slider
              ariaLabel="水印不透明度"
              min={0}
              max={25}
              showValue={false}
              value={options.watermarkOpacity}
              onChange={(value) => setOptions((prev) => ({ ...prev, watermarkOpacity: value }))}
            />
          </div>
        </div>

        <LineupExportLocationPanel
          desktop={save.desktop}
          exportDir={save.exportDir}
          dirBusy={save.dirBusy}
          copiedPath={save.copiedPath}
          feedback={save.feedback}
          onPickDir={() => void save.pickDir()}
          onResetDir={() => void save.resetDir()}
          onCopyPath={(path) => void save.copySavedPath(path)}
          onRevealFile={(path) => void save.revealFile(path)}
        />

        <div className="lc-export-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="lc-export-canvas"
            aria-label="攻略一图流实时预览画布"
          />
        </div>
      </div>
    </Dialog>
  );
});
