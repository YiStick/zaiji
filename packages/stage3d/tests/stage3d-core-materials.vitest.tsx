/** @file 验证 @zaiji/stage3d/core 材质无损热切、纹理预热、DPR 监听与 SkinnedMesh 深度释放。 */
import {
  AnimationClip,
  Bone,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Texture,
  type WebGLRenderer,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  applyStageModelQuality,
  createStageWebGLRenderer,
  disposeThreeSubtree,
  readStageMaterialQuality,
  warmStageTextures,
  watchDevicePixelRatio,
} from "../src/core/index.ts";
import {
  mountStageViewport,
  type StageWebGLRendererLike,
} from "../src/shared/viewport-controller.ts";

describe("@zaiji/stage3d/core 材质质量、预热与资源释放核验", () => {
  it("材质无损还原 premultipliedAlpha、纹理预热、DPR 监听与 SkinnedMesh 深度释放准确", async () => {
    const renderer = {
      capabilities: {
        maxSamples: 4,
        maxTextureSize: 8192,
        getMaxAnisotropy: () => 16,
      },
      getContext: () => ({ SAMPLES: 32937, getParameter: () => 4 }),
      getContextAttributes: () => ({ antialias: false }),
      initTexture: vi.fn(),
    };
    const typed = renderer as unknown as WebGLRenderer;

    expect(
      readStageMaterialQuality(typed, undefined, "balanced").alphaToCoverage,
    ).toBe(false);
    const aaTyped = {
      ...renderer,
      getContextAttributes: () => ({ antialias: true }),
    } as unknown as WebGLRenderer;
    expect(
      readStageMaterialQuality(aaTyped, undefined, "balanced").alphaToCoverage,
    ).toBe(true);
    expect(readStageMaterialQuality(typed, 2, "balanced").alphaToCoverage).toBe(
      true,
    );

    const tex = new Texture();
    const cutMat = new MeshBasicMaterial({
      map: tex,
      alphaTest: 0.5,
      transparent: false,
      premultipliedAlpha: false,
    });
    const grp = new Group();
    const bone = new Bone();
    const skinned = new SkinnedMesh(new BoxGeometry(1, 1, 1), cutMat);
    skinned.bind(new Skeleton([bone]));
    const skelSpy = vi.spyOn(skinned.skeleton, "dispose");
    const emptyMesh = new Mesh(new BoxGeometry(1, 1, 1), [
      cutMat,
      null as unknown as MeshBasicMaterial,
    ]);
    grp.add(bone, skinned, emptyMesh);

    applyStageModelQuality(grp, {
      alphaToCoverage: true,
      anisotropy: 4,
      contactShadow: true,
    });
    expect(cutMat.alphaToCoverage).toBe(true);
    expect(cutMat.premultipliedAlpha).toBe(true);
    expect(skinned.castShadow).toBe(true);

    applyStageModelQuality(grp, {
      alphaToCoverage: false,
      anisotropy: 1,
      contactShadow: false,
    });
    expect(cutMat.alphaToCoverage).toBe(false);
    expect(cutMat.premultipliedAlpha).toBe(false);
    applyStageModelQuality(grp, { alphaToCoverage: false, anisotropy: 1 });

    expect(await warmStageTextures(grp, typed, () => false)).toBe(true);
    expect(renderer.initTexture).toHaveBeenCalledWith(tex);
    expect(await warmStageTextures(grp, typed, () => true)).toBe(false);

    const listeners: Array<() => void> = [];
    const origMatch = window.matchMedia;
    const origDpr = window.devicePixelRatio;
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        addEventListener: (_e: string, fn: () => void) => listeners.push(fn),
        removeEventListener: vi.fn(),
      }),
    });
    const onDpr = vi.fn();
    const stopDpr = watchDevicePixelRatio(onDpr);
    listeners[0]?.();
    expect(onDpr).toHaveBeenCalledOnce();
    stopDpr();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: origMatch,
    });
    Object.defineProperty(window, "devicePixelRatio", {
      configurable: true,
      value: origDpr,
    });

    expect(typeof createStageWebGLRenderer).toBe("function");
    disposeThreeSubtree(grp, false);
    expect(skelSpy).toHaveBeenCalledTimes(1);
    disposeThreeSubtree(grp, true);
    expect(skelSpy).toHaveBeenCalledTimes(2);
  });

  it("mountStageViewport 支持运行期零重建热切 4 档画质（eco <-> ultra）", () => {
    const dispose = vi.fn();
    const fakeRenderer: StageWebGLRendererLike = {
      outputColorSpace: "",
      toneMapping: 0,
      shadowMap: { enabled: false, type: 0 },
      capabilities: { getMaxAnisotropy: () => 8 },
      setClearColor: vi.fn(),
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn(),
      dispose,
    };
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(2, 6, 2), new MeshBasicMaterial()));
    const clip = new AnimationClip("idle", 1, [
      new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]),
    ]);
    const handle = mountStageViewport(
      document.createElement("canvas"),
      { root, animations: [clip] },
      "eco",
      400,
      300,
      {
        activeAction: "idle",
        loopMode: "repeat",
        autoRotate: true,
        particlesEnabled: true,
        wireframe: false,
        backdropOpacity: 0,
        totemVisible: false,
        paused: false,
      },
      () => fakeRenderer,
    );
    expect(handle).not.toBeNull();
    handle!.setQuality("eco");
    handle!.setQuality("ultra");
    handle!.setQuality("balanced");
    expect(dispose).not.toHaveBeenCalled();
    handle!.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });
});
