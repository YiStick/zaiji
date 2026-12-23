/** @file 下拉方案菜单旁侧（或窄屏内联）浮现的排列布局预览卡片，使用不透明主题表面。 */
import {
  presetModeLabel,
  type InstanceStatus,
  type MultiPreset,
  type PresetMiniPreview as MiniPreviewData,
} from '../../multi-launch/presets';
import { PresetMiniPreview } from './PresetMiniPreview';

/** 预览浮层的展示输入与定位样式。 */
interface PresetPreviewPopoverProps {
  /** 当前悬停或键盘聚焦的方案。 */
  readonly preset: MultiPreset;
  /** 该方案对应的缩略图几何数据。 */
  readonly preview: MiniPreviewData;
  /** 各窗口实时运行状态映射。 */
  readonly states: Readonly<Record<string, InstanceStatus>>;
  /** 窄屏空间不足时内联显示在菜单顶部，避免溢出视口。 */
  readonly inline: boolean;
  /** 宽屏旁侧浮现时的固定定位坐标。 */
  readonly style?: { readonly top: number; readonly left: number; readonly width: number };
}

/**
 * 展示单个多开方案的排列缩略图、排列方式与显示器摘要。
 * @param props 方案信息、几何预览与定位模式。
 * @returns 不透明主题浮层卡片。
 */
export function PresetPreviewPopover({
  preset,
  preview,
  states,
  inline,
  style,
}: PresetPreviewPopoverProps) {
  return (
    <div
      className={`wb-launcher-preview${inline ? ' is-inline' : ''}`}
      style={inline ? undefined : style}
      aria-label={`方案排列预览：${preset.name}`}
    >
      <div className="wb-launcher-preview-head">
        <strong className="wb-launcher-preview-title" title={preset.name}>
          {preset.name}
        </strong>
      </div>
      {preset.description && <p className="wb-launcher-preview-desc">{preset.description}</p>}
      <PresetMiniPreview preview={preview} states={states} />
      <p className="wb-preset-meta">
        <span>{presetModeLabel(preset.layout.mode)}</span>
        <span aria-hidden="true">·</span>
        <span>{preview.monitorLabel}</span>
      </p>
    </div>
  );
}
