/** @file 统一透明 WebGL 渲染器工厂、无损材质热切换（alphaToCoverage/AF/柔影）、跨屏 DPR 监听与纹理预热。 */
import {
  Mesh,
  NoToneMapping,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import {
  DEFAULT_STAGE3D_QUALITY,
  type Stage3DQualityProfile,
  type Stage3DQualityTier,
} from "./quality-profiles.ts";
import { getStage3DQualityProfile } from "./quality-resolution.ts";

/** 在材质 userData 中缓存原始 premultipliedAlpha，便于关闭 MSAA 时无损还原。 */
const ORIG_PREMULTIPLIED_KEY = "__zaijiOrigPremultipliedAlpha";

/** GPU 与档位联合核验后的材质质量配置。 */
export interface StageMaterialQuality {
  readonly alphaToCoverage: boolean;
  readonly anisotropy: number;
  readonly contactShadow?: boolean;
}

/** 创建透明 WebGL 渲染器时的可选参数。 */
export interface StageWebGLRendererOptions {
  readonly antialias?: boolean;
  readonly powerPreference?: "low-power" | "high-performance" | "default";
}

/** 创建透明清屏、SRGB 色域的统一 WebGL 渲染器（默认关闭默认帧缓冲冗余 MSAA）。 */
export function createStageWebGLRenderer(
  canvas: HTMLCanvasElement,
  options: StageWebGLRendererOptions = {},
): WebGLRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: options.antialias ?? false,
    powerPreference: options.powerPreference ?? "low-power",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  return renderer;
}

/** 只读查询真实渲染能力并按画质档位收敛材质质量；eco 档强制关闭透明覆盖采样。 */
export function readStageMaterialQuality(
  renderer: {
    readonly getContext: () => WebGLRenderingContext | WebGL2RenderingContext;
    readonly getContextAttributes: () => WebGLContextAttributes | null;
    readonly capabilities: { readonly getMaxAnisotropy: () => number };
  },
  targetSamples?: number,
  tier: Stage3DQualityTier = DEFAULT_STAGE3D_QUALITY,
): StageMaterialQuality {
  const profile = getStage3DQualityProfile(tier);
  const gl = renderer.getContext();
  const samples: unknown = targetSamples ?? gl.getParameter(gl.SAMPLES);
  const hasMultisample =
    profile.maxSamples > 0 &&
    (targetSamples !== undefined
      ? targetSamples > 0
      : renderer.getContextAttributes()?.antialias === true &&
        typeof samples === "number" &&
        samples > 0);
  return {
    alphaToCoverage: hasMultisample,
    anisotropy: Math.max(
      1,
      Math.min(profile.anisotropy, renderer.capabilities.getMaxAnisotropy()),
    ),
    contactShadow: profile.contactShadow,
  };
}

/** 对已加载模型网格应用统一材质质量，支持运行期无损热切换 alphaToCoverage/premultipliedAlpha 与阴影。 */
export function applyStageModelQuality(
  root: Object3D,
  qualityOrProfile: StageMaterialQuality | Stage3DQualityProfile,
  maxHwAnisotropy = 16,
): void {
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const targetAniso = Math.max(
    1,
    Math.min(qualityOrProfile.anisotropy, maxHwAnisotropy),
  );
  const castShadow = qualityOrProfile.contactShadow;

  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (castShadow !== undefined) node.castShadow = castShadow;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of list) {
      if (mat) materials.add(mat);
    }
  });

  for (const mat of materials) {
    const isCutout = mat.alphaTest > 0 && !mat.transparent;
    const coverage = qualityOrProfile.alphaToCoverage && isCutout;
    if (mat.alphaToCoverage !== coverage) {
      mat.alphaToCoverage = coverage;
      mat.needsUpdate = true;
    }
    if (isCutout) {
      const data = mat.userData as Record<string, unknown>;
      if (typeof data[ORIG_PREMULTIPLIED_KEY] !== "boolean") {
        data[ORIG_PREMULTIPLIED_KEY] = mat.premultipliedAlpha;
      }
      const nextPremultiplied = coverage
        ? true
        : (data[ORIG_PREMULTIPLIED_KEY] as boolean);
      if (mat.premultipliedAlpha !== nextPremultiplied) {
        mat.premultipliedAlpha = nextPremultiplied;
        mat.needsUpdate = true;
      }
    }
    for (const value of Object.values(mat)) {
      if (value instanceof Texture) textures.add(value);
    }
  }

  for (const tex of textures) {
    if (tex.anisotropy !== targetAniso) {
      tex.anisotropy = targetAniso;
      tex.needsUpdate = true;
    }
  }
}

/** 跨不同缩放比例显示器时持续监听 DPI 变更并通知重算像素比。 */
export function watchDevicePixelRatio(changed: () => void): () => void {
  let query = window.matchMedia(
    `(resolution: ${window.devicePixelRatio || 1}dppx)`,
  );
  function refresh(): void {
    query.removeEventListener("change", refresh);
    query = window.matchMedia(
      `(resolution: ${window.devicePixelRatio || 1}dppx)`,
    );
    query.addEventListener("change", refresh);
    changed();
  }
  query.addEventListener("change", refresh);
  return () => query.removeEventListener("change", refresh);
}

/** 分批预上传模型贴图，避免首帧集中上传阻塞动画；取消后不再接触 GPU。 */
export async function warmStageTextures(
  root: Object3D,
  renderer: Pick<WebGLRenderer, "initTexture">,
  cancelled: () => boolean,
): Promise<boolean> {
  const textures = new Set<Texture>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of list) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value instanceof Texture) textures.add(value);
      }
    }
  });
  for (const texture of textures) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (cancelled()) return false;
    renderer.initTexture(texture);
  }
  return !cancelled();
}
