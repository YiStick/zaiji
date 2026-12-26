/** @file 批次 2 @zaiji/stage3d 回归单测（一）：单画布持久 WebGLRenderer 连续换模、缩放与真实 MSAA alphaToCoverage。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  NumberKeyframeTrack,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Stage3DViewport } from "../src/index.ts";
import {
  mountStageViewport,
  type StageWebGLRendererLike,
  type ViewportDynamicState,
} from "../src/shared/viewport-controller.ts";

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

describe("@zaiji/stage3d 批次 2 单画布持久渲染器与换模不泄漏", () => {
  afterEach(() => vi.restoreAllMocks());

  it("mountStageViewport 与 Stage3DViewport 在连续切模和缩放期间复用同一渲染器且不提前 dispose", async () => {
    const [renderSpy, setSizeSpy, disposeSpy] = [vi.fn(), vi.fn(), vi.fn()];
    let createdCount = 0;
    const makeRenderer = (): StageWebGLRendererLike => {
      createdCount += 1;
      return {
        outputColorSpace: "",
        toneMapping: 0,
        shadowMap: { enabled: false, type: 0 },
        capabilities: { getMaxAnisotropy: () => 8 },
        getContext: () =>
          ({
            SAMPLES: 0x80a9,
            getParameter: () => 4,
          }) as unknown as WebGLRenderingContext,
        getContextAttributes: () => ({ antialias: true }),
        setClearColor: vi.fn(),
        setPixelRatio: vi.fn(),
        setSize: setSizeSpy,
        render: renderSpy,
        dispose: disposeSpy,
      };
    };

    const handle = mountStageViewport(
      document.createElement("canvas"),
      null,
      "balanced",
      400,
      300,
      INIT_STATE,
      makeRenderer,
    );
    expect(createdCount).toBe(1);
    handle!.setQuality("high");
    handle!.syncState({ ...INIT_STATE, wireframe: true, activeAction: "walk" });
    const cutMatA = new MeshStandardMaterial({
      alphaTest: 0.5,
      transparent: false,
    });
    const rootA = new Group();
    rootA.add(new Mesh(new BoxGeometry(2, 4, 2), cutMatA));
    const clip = new AnimationClip("idle", 1, [
      new NumberKeyframeTrack(".position[y]", [0, 1], [0, 1]),
    ]);

    handle!.setPayload({ root: rootA, animations: [clip] });
    expect(cutMatA.alphaToCoverage).toBe(true);
    handle!.setQuality("eco");
    expect(cutMatA.alphaToCoverage).toBe(false);
    handle!.setQuality("high");
    expect(cutMatA.alphaToCoverage).toBe(true);

    const rootB = new Group();
    rootB.add(new Mesh(new BoxGeometry(3, 6, 3), new MeshStandardMaterial()));
    handle!.setPayload({ root: rootB, animations: [] });
    expect(rootA.parent).toBeNull();
    expect(disposeSpy).not.toHaveBeenCalled();

    handle!.resize(320, 240);
    handle!.resize(320, 240);
    expect(setSizeSpy).toHaveBeenLastCalledWith(320, 240, false);
    handle!.setPayload(null);
    expect(rootB.parent).toBeNull();
    handle!.dispose();
    handle!.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    let resizeObserverCb: (() => void) | undefined;
    const origRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(cb: () => void) {
        resizeObserverCb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<Stage3DViewport payload={null} width={500} height={380} />),
    );
    const region = host.querySelector('[role="region"]') as HTMLElement;
    Object.defineProperties(region, {
      clientWidth: { value: 360, configurable: true },
      clientHeight: { value: 300, configurable: true },
    });
    act(() => resizeObserverCb?.());
    await act(async () =>
      root.render(
        <Stage3DViewport
          payload={{ root: new Group(), animations: [] }}
          width={480}
          height={360}
        />,
      ),
    );
    act(() => root.unmount());
    host.remove();
    globalThis.ResizeObserver = origRO;
  });
});
