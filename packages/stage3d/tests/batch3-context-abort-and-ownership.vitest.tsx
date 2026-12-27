/** @file 批次 3 @zaiji/stage3d 回归单测：脱离 DOM 微任务 forceContextLoss、20 次原地换模 AbortSignal 闭环与已释放载荷拦截。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
  Texture,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SHIKIGAMI_STAGE_MODELS,
  createFetchGlbLoader,
  createStagePreviewStage,
  disposeThreeSubtree,
  isDisposedThreeRoot,
  releaseRendererContext,
  useStage3DModel,
  type Stage3DModelLoader,
  type Stage3DModelSpec,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type ParseCb = (gltf: { scene: Group; animations: AnimationClip[] }) => void;
const gltfParseMock = vi.hoisted(() =>
  vi.fn<(buf: ArrayBuffer, path: string, onLoad: ParseCb) => void>(),
);
const counts = vi.hoisted(() => ({ created: 0, forceLoss: 0 }));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class MockWebGLRenderer {
    outputColorSpace = "";
    toneMapping = 0;
    shadowMap = { enabled: false, type: 0 };
    capabilities = { maxSamples: 0, getMaxAnisotropy: () => 4 };
    getContext = () => ({ SAMPLES: 0, getParameter: () => 0 });
    getContextAttributes = () => ({ antialias: false });
    constructor() {
      counts.created += 1;
    }
    setClearColor() {}
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {}
    forceContextLoss() {
      counts.forceLoss += 1;
    }
  }
  return { ...actual, WebGLRenderer: MockWebGLRenderer };
});

vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    parse = gltfParseMock;
  },
}));

describe("@zaiji/stage3d 批次 3 WebGL 上下文释放、原地换模取消与独占载荷守卫", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    counts.created = 0;
    counts.forceLoss = 0;
  });

  it("releaseRendererContext 兼容 StrictMode 在挂画布并在脱离 DOM 微任务强制释放", async () => {
    const connected = document.createElement("canvas");
    document.body.appendChild(connected);
    const rConn = { dispose: vi.fn(), forceContextLoss: vi.fn() };
    releaseRendererContext(connected, rConn);
    await Promise.resolve();
    expect(rConn.dispose).toHaveBeenCalledOnce();
    expect(rConn.forceContextLoss).not.toHaveBeenCalled();
    connected.remove();

    const rDet = { dispose: vi.fn(), forceContextLoss: vi.fn() };
    releaseRendererContext(document.createElement("canvas"), rDet);
    expect(rDet.forceContextLoss).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(rDet.forceContextLoss).toHaveBeenCalledOnce();
  });

  it("setModel 连续切换 20 次仅创建 1 个上下文并中止全部在途旧请求与解码显存", async () => {
    class StubRo {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", StubRo);
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => undefined);

    const signals: AbortSignal[] = [];
    const disposedStale: number[] = [];
    const parsers: Array<() => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.signal) signals.push(init.signal);
        return String(url).includes("bad")
          ? new Response(null, { status: 404 })
          : new Response(new ArrayBuffer(12), { status: 200 });
      }),
    );
    gltfParseMock.mockImplementation((_b, _p, onLoad) => {
      parsers.push(() => {
        const scene = new Group();
        const geo = new BoxGeometry(2, 4, 2);
        vi.spyOn(geo, "dispose").mockImplementation(() => {
          disposedStale.push(1);
        });
        scene.add(new Mesh(geo, new MeshBasicMaterial()));
        const tr = new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]);
        onLoad({ scene, animations: [new AnimationClip("idle", 1, [tr])] });
      });
    });

    const stage = createStagePreviewStage(document.createElement("canvas"), {
      modelUrl: "/m/0.glb",
    });
    for (let i = 1; i <= 20; i += 1) {
      await (i % 2 === 0
        ? Promise.resolve()
        : new Promise((r) => setTimeout(r, 0)));
      stage.setModel({ modelUrl: `/m/${i}.glb`, yaw: i * 0.05 });
    }
    await new Promise((r) => setTimeout(r, 0));
    expect(counts.created).toBe(1);
    expect(signals.slice(0, 20).every((s) => s.aborted)).toBe(true);
    expect(signals[20]?.aborted).toBe(false);

    const staleCount = parsers.length - 1;
    for (let i = 0; i < staleCount; i += 1) parsers[i]?.();
    await vi.waitFor(() => expect(disposedStale).toHaveLength(staleCount));
    parsers[parsers.length - 1]?.();

    const onError = vi.fn();
    const bad = createStagePreviewStage(document.createElement("canvas"), {
      modelUrl: "/m/bad.glb",
      onError,
    });
    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith(expect.stringContaining("HTTP 404")),
    );
    bad.dispose();
    stage.dispose();
    stage.setModel({ modelUrl: "/m/ignored.glb" });
    await Promise.resolve();
    expect(counts.forceLoss).toBe(2);
  });

  it("createFetchGlbLoader 解码期取消释放子树且 useStage3DModel 拒绝已释放根节点", async () => {
    const abortCtrl = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new ArrayBuffer(16), { status: 200 })),
    );
    let texDisposed = false;
    gltfParseMock.mockImplementationOnce((_b, _p, onLoad) => {
      abortCtrl.abort();
      const scene = new Group();
      const tex = new Texture();
      vi.spyOn(tex, "dispose").mockImplementation(() => (texDisposed = true));
      scene.add(
        new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ map: tex })),
      );
      onLoad({ scene, animations: [] });
    });
    await expect(
      createFetchGlbLoader()(SHIKIGAMI_STAGE_MODELS[0]!, abortCtrl.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(texDisposed).toBe(true);

    const reused = new Group();
    disposeThreeSubtree(reused);
    expect(isDisposedThreeRoot(reused)).toBe(true);
    const badLoader: Stage3DModelLoader = async () => ({
      root: reused,
      animations: [],
    });
    function Harness({ spec }: { readonly spec: Stage3DModelSpec }) {
      const st = useStage3DModel(spec, badLoader);
      return <div data-status={st.status}>{st.errorMessage ?? st.status}</div>;
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<Harness spec={SHIKIGAMI_STAGE_MODELS[0]!} />),
    );
    expect(host.firstElementChild?.getAttribute("data-status")).toBe("error");
    act(() => root.unmount());
    host.remove();
  });
});
