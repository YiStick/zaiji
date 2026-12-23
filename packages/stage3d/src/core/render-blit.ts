/** @file 离屏渲染目标工厂、四点缩采样提交材质与绘制表面接口定义。 */
import {
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Texture,
} from "three";
import type { StageMaterialQuality } from "./material-quality.ts";
import type { Stage3DQualityTier } from "./quality-profiles.ts";

/** 热切换画质后同步给场景与材质的表面状态。 */
export interface StageRenderSurfaceState {
  readonly quality: Stage3DQualityTier;
  readonly samples: number;
  readonly particleScale: number;
  readonly materialQuality: StageMaterialQuality;
}

/** 统一透明绘制表面控制接口。 */
export interface StageRenderSurface {
  readonly samples: number;
  readonly quality: Stage3DQualityTier;
  readonly direct: boolean;
  readonly materialQuality: () => StageMaterialQuality;
  readonly setQuality: (next: Stage3DQualityTier) => StageRenderSurfaceState;
  readonly prepare: (scene: Scene, view: Camera) => Promise<void>;
  readonly resize: (
    width: number,
    height: number,
    deviceRatio: number,
  ) => number;
  readonly model: (scene: Scene, view: Camera, presentNow?: boolean) => void;
  readonly stage: (scene: Scene, view: Camera, stage: Scene) => void;
  readonly effects: (draw: () => void) => void;
  readonly dispose: () => void;
}

/** 离屏目标四点缩采样提交通道。 */
export interface StageSurfaceBlit {
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly setTexture: (texture: Texture) => void;
  readonly setOffset: (x: number, y: number) => void;
  readonly dispose: () => void;
}

/** 创建独立离屏透明多重采样绘制目标。 */
export function createOffscreenRenderTarget(
  samples: number,
): WebGLRenderTarget {
  return new WebGLRenderTarget(1, 1, {
    samples,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    stencilBuffer: false,
  });
}

/** 创建离屏目标缩采样提交管线。 */
export function createStageSurfaceBlit(
  initialTexture: Texture,
): StageSurfaceBlit {
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      image: { value: initialTexture },
      offset: { value: new Vector2() },
    },
    vertexShader: `
      varying vec2 coordinate;
      void main() {
        coordinate = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform vec2 offset;
      varying vec2 coordinate;
      void main() {
        vec4 color = texture2D(image, coordinate + offset);
        color += texture2D(image, coordinate - offset);
        color += texture2D(image, coordinate + vec2(offset.x, -offset.y));
        color += texture2D(image, coordinate + vec2(-offset.x, offset.y));
        color *= 0.25;
        if (color.a > 0.00001) color.rgb /= color.a;
        gl_FragColor = linearToOutputTexel(color);
        gl_FragColor.rgb *= gl_FragColor.a;
      }
    `,
  });
  const geometry = new PlaneGeometry(2, 2);
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    scene,
    camera,
    setTexture(texture: Texture): void {
      material.uniforms.image.value = texture;
    },
    setOffset(x: number, y: number): void {
      (material.uniforms.offset.value as Vector2).set(x, y);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
