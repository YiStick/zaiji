/** @file 工作台方案卡的轻量 SVG 排列缩略图，按真实显示器工作区比例绘制各窗口矩形。 */
import type {
  InstanceStatus,
  PresetMiniPreview as MiniPreviewData,
} from '../../multi-launch/presets';
import '../styles/preset-preview.css';

/** 逻辑画布基准宽度与外侧溢出留白，确保缩略图边框和字号在不同分辨率下清晰一致。 */
const CANVAS_WIDTH = 240;
const CANVAS_PAD = 6;

/** 迷你预览组件的展示输入。 */
interface PresetMiniPreviewProps {
  /** 由多开公共入口计算的显示器工作区与窗口几何数据。 */
  readonly preview: MiniPreviewData;
  /** 按窗口标识索引的实时运行状态，用于高亮已运行窗口。 */
  readonly states: Readonly<Record<string, InstanceStatus>>;
}

/**
 * 渲染工作台方案卡内的 SVG 排列缩略图及越界/离线提示。
 * @param props 缩略图几何数据与窗口实时状态。
 * @returns 等比缩放的 SVG 缩略图区块。
 */
export function PresetMiniPreview({ preview, states }: PresetMiniPreviewProps) {
  /** scale 按真实显示器宽度等比缩放，保留原生宽高比与任务栏位置关系。 */
  const safeWidth = preview.screenWidth > 0 ? preview.screenWidth : 1920;
  const safeHeight = preview.screenHeight > 0 ? preview.screenHeight : 1080;
  const scale = CANVAS_WIDTH / safeWidth;
  const canvasHeight = Math.max(72, Math.round(safeHeight * scale));
  const workX = preview.workX * scale;
  const workY = preview.workY * scale;
  const workWidth = preview.workWidth * scale;
  const workHeight = preview.workHeight * scale;
  const viewBox = `${-CANVAS_PAD} ${-CANVAS_PAD} ${CANVAS_WIDTH + CANVAS_PAD * 2} ${canvasHeight + CANVAS_PAD * 2}`;

  return (
    <div className="wb-preset-preview">
      <div className="wb-preset-preview-frame">
        <svg
          className="wb-preset-preview-svg"
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`排列预览：${preview.monitorLabel}，共 ${preview.rects.length} 个窗口`}
        >
          <rect
            className="wb-preset-preview-screen"
            x={0}
            y={0}
            width={CANVAS_WIDTH}
            height={canvasHeight}
            rx={4}
          />
          <rect
            x={workX}
            y={workY}
            width={workWidth}
            height={workHeight}
            fill="none"
            stroke="var(--z-border-default)"
            strokeWidth={0.8}
            strokeDasharray="3 2"
          />
          {preview.rects.map((rect) => {
            /** rx/ry/rw/rh 为缩放到逻辑画布后的窗口外框几何，超小矩形隐藏文字避免拥挤。 */
            const rx = workX + rect.x * scale;
            const ry = workY + rect.y * scale;
            const rw = Math.max(6, rect.width * scale);
            const rh = Math.max(6, rect.height * scale);
            const isRunning = Boolean(states[rect.id]?.running);
            const rectClass = rect.overflow
              ? 'wb-preset-preview-rect is-overflow'
              : isRunning
                ? 'wb-preset-preview-rect is-running'
                : 'wb-preset-preview-rect';
            const showLabel = rw >= 18 && rh >= 14;
            return (
              <g key={rect.id}>
                <title>{rect.title}</title>
                <rect className={rectClass} x={rx} y={ry} width={rw} height={rh} rx={2.5} />
                {showLabel && (
                  <text
                    className="wb-preset-preview-label"
                    x={rx + rw / 2}
                    y={ry + rh / 2}
                    aria-hidden="true"
                  >
                    {rect.shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {preview.monitorOffline && (
        <p className="wb-preset-overflow-note">原显示器已离线，请前往多开窗口重新选择显示器。</p>
      )}
      {!preview.monitorOffline && preview.hasOverflow && (
        <p className="wb-preset-overflow-note">
          部分窗口超出当前屏幕工作区，建议前往多开窗口微调。
        </p>
      )}
    </div>
  );
}
