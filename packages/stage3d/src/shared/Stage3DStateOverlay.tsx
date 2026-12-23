/** @file 舞台 5 态生命周期容错浮层（加载中 / 未下载 / 下载中 / WebGL 降级）。 */
import { Button, ProgressBar, Spinner } from "@zaiji/ui";
import type { Stage3DPreviewState } from "../types.ts";

/** Stage3DStateOverlay 属性。 */
export interface Stage3DStateOverlayProps {
  readonly stageState: Stage3DPreviewState;
  readonly labelText: string;
  readonly onStateAction?: (next: Stage3DPreviewState) => void;
}

/** 在非就绪态时覆盖舞台显示进度、下载引导或 WebGL 安全降级提示。 */
export function Stage3DStateOverlay({
  stageState,
  labelText,
  onStateAction,
}: Stage3DStateOverlayProps) {
  if (stageState === "ready") return null;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 3,
        background: "var(--z-bg-canvas)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
        padding: 20,
        textAlign: "center",
      }}
    >
      {stageState === "loading" && (
        <>
          <Spinner size="lg" />
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            正在按需加载 {labelText} 3D 骨骼与贴图…
          </div>
        </>
      )}
      {stageState === "uninstalled" && (
        <>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            {labelText}（扩展皮肤包待下载）
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Button
              size="sm"
              variant="primary"
              onClick={() => onStateAction?.("downloading")}
            >
              一键下载该皮肤 3D
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onStateAction?.("ready")}
            >
              切回内置基准实模
            </Button>
          </div>
        </>
      )}
      {stageState === "downloading" && (
        <>
          <div className="z-num" style={{ fontWeight: 700, fontSize: 13 }}>
            正在下载皮肤模型包… 64%
          </div>
          <div style={{ width: 220 }}>
            <ProgressBar value={64} ariaLabel="模型下载进度" />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onStateAction?.("uninstalled")}
          >
            取消下载
          </Button>
        </>
      )}
      {stageState === "error" && (
        <>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            WebGL 上下文受限，已安全降级保护
          </div>
          <Button
            size="sm"
            variant="primary"
            onClick={() => onStateAction?.("ready")}
          >
            恢复 3D 舞台预览
          </Button>
        </>
      )}
    </div>
  );
}
