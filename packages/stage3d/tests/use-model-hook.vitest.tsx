/** @file 验证 @zaiji/stage3d useStage3DModel 竞态取消、异常与置空释放分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  SHIKIGAMI_STAGE_MODELS,
  useStage3DModel,
  type Stage3DLoadedPayload,
  type Stage3DModelLoader,
  type Stage3DModelSpec,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function ModelHookHarness({
  spec,
  loader,
}: {
  readonly spec: Stage3DModelSpec | null;
  readonly loader?: Stage3DModelLoader;
}) {
  const st = useStage3DModel(spec, loader);
  return <div data-status={st.status}>{st.errorMessage ?? st.status}</div>;
}

describe("@zaiji/stage3d 生命周期竞态 Hook 分支核验", () => {
  it("useStage3DModel 处理切模竞态回收、加载异常分支与置空释放", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    let resolveSlow!: (v: Stage3DLoadedPayload) => void;
    const orphanGeo = new BoxGeometry(1, 1, 1);
    const orphanDispose = vi.spyOn(orphanGeo, "dispose");
    const orphanRoot = new Group();
    orphanRoot.add(new Mesh(orphanGeo, new MeshStandardMaterial()));

    const raceLoader: Stage3DModelLoader = (spec) => {
      if (spec.id === "slow") {
        return new Promise((res) => {
          resolveSlow = res;
        });
      }
      return Promise.resolve({ root: new Group(), animations: [] });
    };

    const slowSpec: Stage3DModelSpec = {
      ...SHIKIGAMI_STAGE_MODELS[0]!,
      id: "slow",
    };
    const fastSpec: Stage3DModelSpec = {
      ...SHIKIGAMI_STAGE_MODELS[0]!,
      id: "fast",
    };

    await act(async () => {
      root.render(<ModelHookHarness spec={slowSpec} loader={raceLoader} />);
    });
    await act(async () => {
      root.render(<ModelHookHarness spec={fastSpec} loader={raceLoader} />);
    });
    await act(async () => {
      resolveSlow({ root: orphanRoot, animations: [] });
    });
    expect(orphanDispose).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.render(<ModelHookHarness spec={null} loader={raceLoader} />);
    });
    expect(host.textContent).toContain("idle");

    const errLoader: Stage3DModelLoader = async () => {
      throw new Error("解码损坏");
    };
    await act(async () => {
      root.render(<ModelHookHarness spec={fastSpec} loader={errLoader} />);
    });
    expect(host.textContent).toContain("解码损坏");

    const strErrLoader: Stage3DModelLoader = async () => {
      throw "未知错误";
    };
    await act(async () => {
      root.render(<ModelHookHarness spec={slowSpec} loader={strErrLoader} />);
    });
    expect(host.textContent).toContain("3D 模型加载失败");

    act(() => root.unmount());
    host.remove();
  });
});
