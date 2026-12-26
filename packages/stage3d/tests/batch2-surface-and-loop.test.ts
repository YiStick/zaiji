/** @file 批次 2 @zaiji/stage3d 回归单测（二）：无 MSAA 上下文 alphaToCoverage 防噪、0x0 表面钳制、帧循环防崩与销毁后守卫。 */
import {
  AnimationClip,
  BoxGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  STAGE3D_QUALITY_PROFILES,
  createStageFrameLoop,
  createStagePreviewStage,
  createStageRenderSurface,
} from "../src/index.ts";
import {
  mountStageViewport,
  type ViewportDynamicState,
} from "../src/shared/viewport-controller.ts";
import { syncStageLightingQuality } from "../src/shared/viewport-scene-framing.ts";

const INIT_STATE: ViewportDynamicState = {
  activeAction: "idle",
  loopMode: "repeat",
  autoRotate: false,
  particlesEnabled: false,
  wireframe: false,
  backdropOpacity: 0,
  totemVisible: false,
  paused: false,
};

describe("@zaiji/stage3d 批次 2 表面尺寸钳制与渲染循环防崩", () => {
  afterEach(() => vi.restoreAllMocks());

  it("eco 无 MSAA 热切保持 alphaToCoverage 关闭，DPR 监听、动作交叉淡入、销毁后守卫与灯光阴影回收生效", () => {
    const dprCallbacks: Array<() => void> = [];
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        addEventListener: (_e: string, cb: () => void) => dprCallbacks.push(cb),
        removeEventListener: vi.fn(),
      }),
    });

    try {
      const cutMat = new MeshStandardMaterial({
        alphaTest: 0.5,
        transparent: false,
      });
      const root = new Group();
      root.add(new Mesh(new BoxGeometry(1, 2, 1), cutMat));
      const track = new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]);
      const clips = [
        new AnimationClip("idle", 1, [track]),
        new AnimationClip("dance", 1, [track]),
      ];

      const handle = mountStageViewport(
        document.createElement("canvas"),
        { root, animations: clips },
        "eco",
        300,
        200,
        INIT_STATE,
        () => ({
          outputColorSpace: "",
          toneMapping: 0,
          setClearColor: vi.fn(),
          setPixelRatio: vi.fn(),
          setSize: vi.fn(),
          render: vi.fn(),
          dispose: vi.fn(),
        }),
      );
      dprCallbacks[0]?.();
      handle!.setQuality("ultra");
      expect(cutMat.alphaToCoverage).toBe(false);
      handle!.syncState({
        ...INIT_STATE,
        activeAction: "dance",
        loopMode: "once",
      });
      handle!.setPayload({ root, animations: clips });
      handle!.dispose();
      handle!.setPayload(null);
      handle!.resize(120, 90);
      handle!.syncState(INIT_STATE);
      handle!.setQuality("balanced");

      const keyLight = new DirectionalLight();
      const rimLight = new DirectionalLight();
      const mapDispose = vi.fn();
      keyLight.shadow.map = {
        dispose: mapDispose,
      } as unknown as WebGLRenderTarget;
      syncStageLightingQuality(
        keyLight,
        rimLight,
        STAGE3D_QUALITY_PROFILES.eco,
      );
      expect(mapDispose).toHaveBeenCalledOnce();
      expect(keyLight.shadow.map).toBeNull();
    } finally {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: origMatchMedia,
      });
    }
  });

  it("0x0/NaN 表面尺寸钳制、帧循环捕获致命错误自动停帧与预览初始化兜底生效", () => {
    const setSize = vi.fn();
    const fakeGpu = {
      autoClear: true,
      capabilities: {
        maxSamples: 0,
        maxTextureSize: 4096,
        getMaxAnisotropy: () => 4,
      },
      getContext: () => ({ SAMPLES: 0, getParameter: () => 0 }),
      getContextAttributes: () => ({ antialias: false }),
      setPixelRatio: vi.fn(),
      setSize,
      getRenderTarget: () => null,
      setRenderTarget: vi.fn(),
      render: vi.fn(),
    } as unknown as WebGLRenderer;
    const surface = createStageRenderSurface(fakeGpu, "eco", "desktop");
    surface.resize(0, -20, 1);
    surface.resize(Number.NaN, Number.NaN, 1);
    expect(setSize).toHaveBeenLastCalledWith(1, 1, false);
    surface.dispose();

    const rafQueue: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) =>
      rafQueue.push(cb),
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(
      () => undefined,
    );
    let drawCalls = 0;
    const loop = createStageFrameLoop(
      () => {
        drawCalls += 1;
        throw new Error("fatal shader error");
      },
      () => true,
    );
    expect(() => rafQueue.shift()?.(100)).not.toThrow();
    expect(drawCalls).toBe(1);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(rafQueue).toHaveLength(0);
    loop.dispose();

    const badCanvas = document.createElement("canvas");
    vi.spyOn(badCanvas, "getContext").mockImplementation(() => null);
    const onError = vi.fn();
    const stage = createStagePreviewStage(badCanvas, {
      modelUrl: "/x.glb",
      onError,
    });
    expect(onError).toHaveBeenCalledWith(
      expect.stringContaining("3D 预览初始化失败"),
    );
    expect(stage.playAction("idle")).toBe(false);
    stage.setQuality("high");
    stage.resetView();
    stage.dispose();
  });
});
