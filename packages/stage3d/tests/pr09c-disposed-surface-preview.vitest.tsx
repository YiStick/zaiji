/** @file PR-09C 回归单测：预览舞台换模清屏与清待播动作、绘制表面销毁后幂等空操作守卫。 */
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createStagePreviewStage,
  createStageRenderSurface,
} from "../src/index.ts";

const previewMocks = vi.hoisted(() => ({
  loadQueue: [] as Array<() => Promise<unknown>>,
  clear: vi.fn(),
  render: vi.fn(),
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
    setClearColor() {}
    setPixelRatio() {}
    setSize() {}
    clear = previewMocks.clear;
    render = previewMocks.render;
    dispose() {}
    forceContextLoss() {}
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
      const next = previewMocks.loadQueue.shift();
      (next ? next() : Promise.reject(new Error("empty queue"))).then(
        onLoad,
        onError,
      );
    }
  },
}));

function makeAnimatedGltf() {
  const scene = new Group();
  scene.add(new Mesh(new BoxGeometry(2, 6, 2), new MeshBasicMaterial()));
  const tr = new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]);
  return {
    scene,
    animations: [
      new AnimationClip("idle", 1, [tr]),
      new AnimationClip("dance", 1.5, [tr]),
    ],
  };
}

describe("PR-09C @zaiji/stage3d 预览清屏与绘制表面销毁守卫回归", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    previewMocks.loadQueue.length = 0;
  });

  it("createStagePreviewStage 换模清空旧角色 pendingAction，且新模型加载失败前立即透明清屏", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).includes("char-a")) {
          return new Promise<Response>(() => {});
        }
        return Promise.resolve(
          String(url).includes("fail")
            ? new Response(null, { status: 404 })
            : new Response(new ArrayBuffer(16), { status: 200 }),
        );
      }),
    );

    previewMocks.loadQueue.push(async () => makeAnimatedGltf());
    const onActionChange = vi.fn();
    const onError = vi.fn();
    const stage = createStagePreviewStage(document.createElement("canvas"), {
      modelUrl: "/char-a.glb",
      onActionChange,
      onError,
    });
    expect(stage.playAction("dance")).toBe(true);
    stage.setModel({ modelUrl: "/char-b.glb" });
    await vi.waitFor(() => expect(onActionChange).toHaveBeenCalledWith("idle"));
    expect(onActionChange).not.toHaveBeenCalledWith("dance");

    previewMocks.clear.mockClear();
    previewMocks.render.mockClear();
    stage.setModel({ modelUrl: "/char-c-fail.glb" });
    expect(previewMocks.clear).toHaveBeenCalledTimes(1);
    expect(previewMocks.render).toHaveBeenCalledTimes(1);
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith(expect.stringContaining("HTTP 404")),
    );

    stage.dispose();
    expect(stage.playAction("idle")).toBe(false);
  });

  it("createStageRenderSurface 在 dispose() 后对全部绘制、热切画质与异步编译保持幂等空操作", async () => {
    const setRenderTarget = vi.fn();
    const render = vi.fn();
    const compileAsync = vi.fn(async () => undefined);
    const fakeGpu = {
      autoClear: true,
      capabilities: {
        maxSamples: 4,
        maxTextureSize: 4096,
        getMaxAnisotropy: () => 8,
      },
      getContext: () => ({ SAMPLES: 0, getParameter: () => 4 }),
      getContextAttributes: () => ({ antialias: true }),
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      getRenderTarget: () => null,
      setRenderTarget,
      clearDepth: vi.fn(),
      render,
      compileAsync,
    } as unknown as WebGLRenderer;

    const surface = createStageRenderSurface(fakeGpu, "high", "desktop");
    surface.dispose();
    surface.dispose();
    setRenderTarget.mockClear();
    render.mockClear();

    const scene = new Scene();
    const cam = new PerspectiveCamera();
    expect(surface.resize(800, 600, 2)).toBe(1);
    expect(surface.setQuality("eco").quality).toBe("high");
    await surface.prepare(scene, cam);
    const drawFx = vi.fn();
    surface.model(scene, cam);
    surface.stage(scene, cam, new Scene());
    surface.effects(drawFx);

    expect(setRenderTarget).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(compileAsync).not.toHaveBeenCalled();
    expect(drawFx).not.toHaveBeenCalled();
  });
});
