/** @file Three.js 视口轨道相机 360° 拖拽旋转与滚轮缩放控制器（重导出场景取景辅助保持模块兼容）。 */
import type { PerspectiveCamera, Vector3 } from "three";

export {
  applySubtreeWireframe,
  buildFramedStageScene,
  frameModelInStageScene,
} from "./viewport-scene-framing.ts";

/** 轨道相机交互控制器接口。 */
export interface OrbitCameraBinding {
  readonly isDragging: () => boolean;
  readonly rotateAuto: (deltaYaw: number) => void;
  readonly fit: (nextTargetY: number, nextBaseDist: number) => void;
  readonly reset: (nextInitialYaw?: number) => void;
  readonly dispose: () => void;
}

/** 为目标画布挂载鼠标拖拽 360° 旋转与滚轮缩放事件，交互时通知回调唤醒渲染。 */
export function attachOrbitCamera(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  target: Vector3,
  baseDist: number,
  options?: { readonly initialYaw?: number; readonly onInteract?: () => void },
): OrbitCameraBinding {
  let initialYaw = options?.initialYaw ?? 0;
  let yaw = initialYaw;
  let pitch = 0.08;
  let zoom = 1;
  let distBase = baseDist;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const sync = (): void => {
    const dist = distBase * zoom;
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(target);
  };
  sync();

  const onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    options?.onInteract?.();
  };
  const onMove = (e: PointerEvent): void => {
    if (!dragging) return;
    yaw -= (e.clientX - lastX) * 0.01;
    pitch = Math.max(
      -0.35,
      Math.min(0.65, pitch + (e.clientY - lastY) * 0.008),
    );
    lastX = e.clientX;
    lastY = e.clientY;
    sync();
    options?.onInteract?.();
  };
  const onUp = (): void => {
    dragging = false;
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoom = Math.max(0.55, Math.min(1.85, zoom + (e.deltaY > 0 ? 0.08 : -0.08)));
    sync();
    options?.onInteract?.();
  };

  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("blur", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  return {
    isDragging: () => dragging,
    rotateAuto: (deltaYaw) => {
      yaw += deltaYaw;
      sync();
    },
    fit: (nextTargetY, nextBaseDist) => {
      target.y = nextTargetY;
      distBase = nextBaseDist;
      sync();
    },
    reset: (nextInitialYaw) => {
      if (nextInitialYaw !== undefined) initialYaw = nextInitialYaw;
      yaw = initialYaw;
      pitch = 0.08;
      zoom = 1;
      sync();
      options?.onInteract?.();
    },
    dispose: () => {
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("blur", onUp);
      canvas.removeEventListener("wheel", onWheel);
    },
  };
}
