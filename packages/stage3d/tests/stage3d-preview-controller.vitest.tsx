/** @file 验证统一预览舞台 createStagePreviewStage 与 viewport-controller 零重建热切画质。 */
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStagePreviewStage } from "../src/shared/preview-controller.ts";

const mocks = vi.hoisted(() => ({
  loadAsync: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  render: vi.fn(),
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
  setSize: vi.fn(),
  setPixelRatio: vi.fn(),
  setClearColor: vi.fn(),
  resizeCb: undefined as (() => void) | undefined,
  disconnect: vi.fn(),
}));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class MockWebGLRenderer {
    outputColorSpace = "";
    toneMapping = 0;
    shadowMap = { enabled: false, type: 0 };
    capabilities = { maxSamples: 0, getMaxAnisotropy: () => 4 };
    getContext = () => ({ SAMPLES: 0, getParameter: () => 0 });
    getContextAttributes = () => ({ antialias: false });
    setClearColor = mocks.setClearColor;
    setPixelRatio = mocks.setPixelRatio;
    setSize = mocks.setSize;
    render = mocks.render;
    dispose = mocks.dispose;
    forceContextLoss = mocks.forceContextLoss;
  }
  return { ...actual, WebGLRenderer: MockWebGLRenderer };
});

vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    parse(
      _buf: ArrayBuffer,
      _path: string,
      onLoad: (gltf: unknown) => void,
      onError: (err: unknown) => void,
    ) {
      mocks.loadAsync().then(onLoad, onError);
    }
  },
}));

function makeGltf() {
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry(4, 12, 4), new MeshBasicMaterial()));
  const track = new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]);
  return {
    scene,
    animations: [
      new AnimationClip("idle", 1, [track]),
      new AnimationClip("win", 2, [track]),
    ],
  };
}

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, {
    clientWidth: { value: 320, configurable: true },
    clientHeight: { value: 400, configurable: true },
  });
  return canvas;
}

describe("@zaiji/stage3d 统一预览舞台与零重建热切", () => {
  const rafs: FrameRequestCallback[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    rafs.length = 0;
    mocks.resizeCb = undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          mocks.resizeCb = cb;
        }
        observe() {}
        disconnect = mocks.disconnect;
      },
    );
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      rafs.push(cb),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new ArrayBuffer(16), { status: 200 })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("createStagePreviewStage 支持加载、预入队动作、热切 4 档、播完回退、报错与卸载回收", async () => {
    mocks.loadAsync.mockResolvedValueOnce(makeGltf());
    const [onReady, onActionChange, onClipsLoaded] = [
      vi.fn(),
      vi.fn(),
      vi.fn(),
    ];
    const stage = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/mock/model.glb",
      scale: 1.1,
      yaw: 0.2,
      quality: "balanced",
      onReady,
      onActionChange,
      onClipsLoaded,
    });
    expect(stage.playAction("win")).toBe(true);
    await vi.waitFor(() => expect(onClipsLoaded).toHaveBeenCalledOnce());
    expect(onActionChange).toHaveBeenCalledWith("win");
    expect(stage.playAction("idle")).toBe(true);
    expect(stage.playAction("missing")).toBe(false);
    stage.setQuality("ultra");
    mocks.resizeCb?.();
    rafs[rafs.length - 1]?.(100);
    expect(onReady).toHaveBeenCalledOnce();
    stage.resetView();
    stage.dispose();
    stage.dispose();
    stage.setQuality("eco");
    mocks.resizeCb?.();
    expect(mocks.dispose).toHaveBeenCalledOnce();
    expect(mocks.forceContextLoss).not.toHaveBeenCalled();

    mocks.loadAsync.mockResolvedValueOnce(makeGltf());
    const onAuto = vi.fn();
    const sAuto = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/auto.glb",
      onActionChange: onAuto,
    });
    await vi.waitFor(() => expect(onAuto).toHaveBeenCalledWith("idle"));
    sAuto.playAction("win");
    for (let t = 100; t <= 2600; t += 90) rafs[rafs.length - 1]?.(t);
    expect(onAuto).toHaveBeenLastCalledWith("idle");
    sAuto.dispose();

    const empty = new Group();
    empty.add(new Mesh(new BoxGeometry(2, 4, 2), new MeshBasicMaterial()));
    mocks.loadAsync.mockResolvedValueOnce({ scene: empty, animations: [] });
    const sEmpty = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/empty.glb",
    });
    sEmpty.playAction("missing");
    await vi.waitFor(() => expect(mocks.loadAsync).toHaveBeenCalledTimes(3));
    await Promise.resolve();
    sEmpty.setQuality("high");
    sEmpty.dispose();

    mocks.loadAsync.mockRejectedValueOnce(new Error("404"));
    const onErr = vi.fn();
    const s2 = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/404.glb",
      onError: onErr,
    });
    await vi.waitFor(() =>
      expect(onErr).toHaveBeenCalledWith(expect.stringContaining("加载失败")),
    );
    s2.dispose();

    let lateResolve!: (v: unknown) => void;
    mocks.loadAsync.mockReturnValueOnce(new Promise((r) => (lateResolve = r)));
    const onLate = vi.fn();
    const s3 = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/late.glb",
      onReady: onLate,
    });
    s3.dispose();
    lateResolve(makeGltf());
    await Promise.resolve();
    expect(onLate).not.toHaveBeenCalled();

    mocks.loadAsync.mockReturnValueOnce(new Promise(() => {}));
    mocks.render.mockImplementationOnce(() => {
      throw new Error("gl lost");
    });
    const onDrawErr = vi.fn();
    const s4 = createStagePreviewStage(makeCanvas(), {
      modelUrl: "/err.glb",
      onError: onDrawErr,
    });
    rafs[rafs.length - 1]?.(200);
    expect(onDrawErr).toHaveBeenCalledWith(expect.stringContaining("绘制失败"));
    s4.dispose();
  });
});
