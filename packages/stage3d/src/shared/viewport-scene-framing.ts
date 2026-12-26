/** @file Three.js 舞台场景三点打光、模型包围盒居中接地取景与子树线框切换辅助。 */
import {
  AmbientLight,
  Box3,
  DirectionalLight,
  Mesh,
  NoToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import type { Stage3DQualityProfile } from "../core/quality-profiles.ts";
import type { StageWebGLRendererLike } from "./viewport-types.ts";

/** 创建或复用透明舞台 WebGL 渲染器并初始化色域、阴影贴图与透明清屏。 */
export function initViewportRenderer(
  canvas: HTMLCanvasElement,
  profile: Stage3DQualityProfile,
  rendererFactory?: () => StageWebGLRendererLike,
): StageWebGLRendererLike | null {
  let renderer: StageWebGLRendererLike;
  try {
    renderer = rendererFactory
      ? rendererFactory()
      : new WebGLRenderer({
          canvas,
          alpha: true,
          antialias: profile.antialias,
          powerPreference: profile.powerPreference,
        });
  } catch {
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = profile.contactShadow;
    renderer.shadowMap.type = PCFSoftShadowMap;
  }
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/** 计算模型包围盒居中接地并将模型挂载入舞台场景，返回推荐相机观察点高度、基准距离与跨度。 */
export function frameModelInStageScene(
  scene: Scene,
  root: Object3D,
  cameraFov = 35,
): {
  readonly targetY: number;
  readonly baseDist: number;
  readonly maxSpan: number;
} {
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
  const targetY = Math.max(size.y * 0.48, 2);
  const baseDist =
    (maxSpan / (2 * Math.tan((cameraFov * Math.PI) / 360))) * 1.38;
  return { targetY, baseDist, maxSpan };
}

/** 构建带三点轮廓光与自动包围盒居中对齐的舞台三维场景，返回可控灯光支持零重建热切画质。 */
export function buildFramedStageScene(
  root: Object3D | null,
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

  const camera = new PerspectiveCamera(
    35,
    Math.max(1, width) / Math.max(1, height),
    0.1,
    400,
  );
  const framed = root
    ? frameModelInStageScene(scene, root, camera.fov)
    : { targetY: 4, baseDist: 14, maxSpan: 8 };
  const target = new Vector3(0, framed.targetY, 0);
  return {
    scene,
    camera,
    keyLight,
    rimLight,
    target,
    baseDist: framed.baseDist,
    maxSpan: framed.maxSpan,
  };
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

/** 按新画质档位同步主光阴影贴图释放与轮廓背光强度。 */
export function syncStageLightingQuality(
  keyLight: DirectionalLight,
  rimLight: DirectionalLight,
  profile: Stage3DQualityProfile,
  shadowMap?: { enabled: boolean },
): void {
  if (shadowMap) shadowMap.enabled = profile.contactShadow;
  keyLight.castShadow = profile.contactShadow;
  if (!profile.contactShadow && keyLight.shadow.map) {
    keyLight.shadow.map.dispose();
    keyLight.shadow.map = null;
  }
  rimLight.intensity = profile.rimLightIntensity;
  rimLight.visible = profile.rimLightIntensity > 0;
}
