/** @file Three.js 视口灯光取景、轨道相机拖拽缩放与线框材质同步辅助模块。 */
import {
  AmbientLight,
  Box3,
  DirectionalLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import type { Stage3DQualityProfile } from "../core/quality-profiles.ts";

/** 构建带三点轮廓光与自动包围盒居中对齐的舞台三维场景，返回可控灯光支持零重建热切画质。 */
export function buildFramedStageScene(
  root: Object3D,
  width: number,
  height: number,
  profile: Stage3DQualityProfile,
): {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly keyLight: DirectionalLight;
  readonly rimLight: DirectionalLight;
  readonly target: Vector3;
  readonly baseDist: number;
  readonly maxSpan: number;
} {
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.32));
  const keyLight = new DirectionalLight(0xfff6e8, 1.48);
  keyLight.position.set(4, 10, 7);
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.castShadow = profile.contactShadow;
  scene.add(keyLight);

  const rimLight = new DirectionalLight(0x8be2ff, profile.rimLightIntensity);
  rimLight.position.set(-5, 7, -6);
  rimLight.visible = profile.rimLightIntensity > 0;
  scene.add(rimLight);

  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(root);
  const size = bounds.isEmpty()
    ? new Vector3(4, 8, 4)
    : bounds.getSize(new Vector3());
  const center = bounds.isEmpty()
    ? new Vector3(0, 4, 0)
    : bounds.getCenter(new Vector3());
  if (!bounds.isEmpty()) root.position.set(-center.x, -bounds.min.y, -center.z);
  scene.add(root);

  const maxSpan = Math.max(size.y, size.x * 0.85, 6);
  const camera = new PerspectiveCamera(
    35,
    width / Math.max(1, height),
    0.1,
    400,
  );
  const target = new Vector3(0, Math.max(size.y * 0.48, 2), 0);
  const baseDist =
    (maxSpan / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.38;
  return { scene, camera, keyLight, rimLight, target, baseDist, maxSpan };
}

/** 递归同步子树全部网格材质的 wireframe 线框开关。 */
export function applySubtreeWireframe(root: Object3D, on: boolean): void {
  root.traverse((node) => {
    if (node instanceof Mesh && node.material) {
      const mats: Material[] = Array.isArray(node.material)
        ? node.material
        : [node.material];
      for (const m of mats) {
        if ("wireframe" in m) {
          (m as Material & { wireframe: boolean }).wireframe = on;
        }
      }
    }
  });
}

/** 轨道相机交互控制器接口。 */
export interface OrbitCameraBinding {
  readonly isDragging: () => boolean;
  readonly rotateAuto: (deltaYaw: number) => void;
  readonly fit: (nextTargetY: number, nextBaseDist: number) => void;
  readonly reset: () => void;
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
  const initialYaw = options?.initialYaw ?? 0;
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
    reset: () => {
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
