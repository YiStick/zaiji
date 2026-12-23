/** @file 验证 @zaiji/stage3d 4 档硬件调优、视口渲染循环、帧率节流与销毁分支。 */
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
  Object3D,
  PerspectiveCamera,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  STAGE3D_HARDWARE_BASELINE,
  STAGE3D_QUALITY_PROFILES,
  STAGE3D_QUALITY_TIERS,
  applyStageModelQuality,
  resolveStage3DPixelRatio,
} from "../src/shared/quality-tuning.ts";
import {
  mountStageViewport,
  type StageWebGLRendererLike,
  type ViewportDynamicState,
} from "../src/shared/viewport-controller.ts";
import { attachOrbitCamera } from "../src/shared/viewport-orbit.ts";

const BASE_STATE: ViewportDynamicState = {
  activeAction: "fallback-clip",
  loopMode: "repeat",
  autoRotate: true,
  particlesEnabled: true,
  wireframe: false,
  backdropOpacity: 0.5,
  totemVisible: true,
  paused: false,
};

describe("@zaiji/stage3d 4 档硬件标定与视口控制器全分支", () => {
  it("4 档硬件标定像素比预算与材质各向异性/alphaToCoverage 调优准确", () => {
    expect(STAGE3D_HARDWARE_BASELINE).toContain("RTX 4070 SUPER");
    expect(STAGE3D_QUALITY_TIERS).toEqual(["eco", "balanced", "high", "ultra"]);
    expect(
      resolveStage3DPixelRatio(560, 420, 1, STAGE3D_QUALITY_PROFILES.eco),
    ).toBe(1);
    expect(
      resolveStage3DPixelRatio(560, 420, 2, STAGE3D_QUALITY_PROFILES.ultra),
    ).toBe(3);
    expect(
      resolveStage3DPixelRatio(
        4000,
        4000,
        Number.NaN,
        STAGE3D_QUALITY_PROFILES.eco,
      ),
    ).toBe(1);

    const tex = new Texture();
    const cutMat = new MeshStandardMaterial({
      map: tex,
      alphaTest: 0.5,
      transparent: false,
    });
    const plainMat = new MeshStandardMaterial();
    const grp = new Group();
    grp.add(new Object3D());
    grp.add(new Mesh(new BoxGeometry(1, 1, 1), [cutMat, plainMat]));

    applyStageModelQuality(grp, STAGE3D_QUALITY_PROFILES.ultra, 8);
    expect(cutMat.alphaToCoverage).toBe(true);
    expect(plainMat.alphaToCoverage).toBe(false);
    expect(tex.anisotropy).toBe(8);
    applyStageModelQuality(grp, STAGE3D_QUALITY_PROFILES.ultra, 8);
  });

  it("mountStageViewport 完整覆盖 ultra 柔影逆光、eco 低功耗、骨骼混合与销毁", () => {
    const rafCallbacks: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;
    const origDpr = window.devicePixelRatio;
    globalThis.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    globalThis.cancelAnimationFrame = vi.fn();
    Object.defineProperty(window, "devicePixelRatio", {
      value: 0,
      configurable: true,
    });

    try {
      const disposeSpy = vi.fn();
      const shadowMap = { enabled: false, type: 0 };
      const makeRenderer = (withCaps: boolean): StageWebGLRendererLike => ({
        outputColorSpace: "",
        toneMapping: 0,
        shadowMap: withCaps ? shadowMap : undefined,
        capabilities: withCaps ? { getMaxAnisotropy: () => 16 } : undefined,
        setClearColor: vi.fn(),
        setPixelRatio: vi.fn(),
        setSize: vi.fn(),
        render: vi.fn(),
        dispose: disposeSpy,
      });

      const root = new Group();
      const matA = new MeshStandardMaterial();
      root.add(new Mesh(new BoxGeometry(2, 6, 2), [matA, new Material()]));
      const clips = [
        new AnimationClip("idle", 1, [
          new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]),
        ]),
        new AnimationClip("book", 1, [
          new NumberKeyframeTrack(".position[y]", [0, 1], [1, 0]),
        ]),
      ];

      const canvas = document.createElement("canvas");
      const handle = mountStageViewport(
        canvas,
        { root, animations: clips },
        "ultra",
        400,
        0,
        BASE_STATE,
        () => makeRenderer(true),
      );
      expect(handle).not.toBeNull();
      expect(shadowMap.enabled).toBe(true);

      rafCallbacks[rafCallbacks.length - 1]!(100);
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", { clientX: 5, clientY: 5 }),
      );
      rafCallbacks[rafCallbacks.length - 1]!(200);
      window.dispatchEvent(new PointerEvent("pointerup"));
      window.dispatchEvent(
        new PointerEvent("pointermove", { clientX: 20, clientY: 20 }),
      );

      handle!.syncState({ ...BASE_STATE, autoRotate: false });
      handle!.syncState({
        activeAction: "book",
        loopMode: "once",
        autoRotate: false,
        particlesEnabled: false,
        wireframe: true,
        backdropOpacity: 0,
        totemVisible: false,
        paused: true,
      });
      expect(matA.wireframe).toBe(true);
      rafCallbacks[rafCallbacks.length - 1]!(500);
      handle!.resetCamera();
      handle!.dispose();
      expect(disposeSpy).toHaveBeenCalledTimes(1);

      const orbit = attachOrbitCamera(
        canvas,
        new PerspectiveCamera(35, 1, 0.1, 200),
        new Vector3(0, 2, 0),
        10,
      );
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      orbit.dispose();

      mountStageViewport(
        canvas,
        { root: new Group(), animations: [] },
        "eco",
        300,
        240,
        { ...BASE_STATE, autoRotate: false, particlesEnabled: false },
        () => makeRenderer(false),
      )?.dispose();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
      Object.defineProperty(window, "devicePixelRatio", {
        value: origDpr,
        configurable: true,
      });
    }
  });
});
