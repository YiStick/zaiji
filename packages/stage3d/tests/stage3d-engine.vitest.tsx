/** @file 验证 @zaiji/stage3d 双分支正交规则、显存深度释放与切模竞态回收。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  ONMYOJI_STAGE_MODELS,
  SHIKIGAMI_STAGE_MODELS,
  Stage3DStudio,
  computeShiranuiBackdropOpacity,
  disposeThreeSubtree,
  resolveTotemVisibility,
  syncActionPropsOnBones,
  type Stage3DModelLoader,
} from "../src/index.ts";

describe("@zaiji/stage3d 双分支正交规则与 GPU 显存释放核验", () => {
  it("disposeThreeSubtree 深度释放几何体、材质与贴图，syncActionPropsOnBones 精确跟随动作", () => {
    const geo = new BufferGeometry();
    const tex = new Texture();
    const mat = new MeshStandardMaterial({ map: tex });
    const geoSpy = vi.spyOn(geo, "dispose");
    const texSpy = vi.spyOn(tex, "dispose");
    const matSpy = vi.spyOn(mat, "dispose");

    const group = new Group();
    const handBone = new Object3D();
    handBone.name = "Bip01_R_Hand";
    group.add(new Mesh(geo, mat), handBone);

    const fan = new Object3D();
    expect(
      syncActionPropsOnBones(
        group,
        [
          {
            propId: "fan",
            boneName: "Bip01_R_Hand",
            triggerActions: ["book"],
          },
        ],
        { fan },
        "idle",
      ),
    ).toEqual([]);
    expect(fan.visible).toBe(false);

    expect(
      syncActionPropsOnBones(
        group,
        [
          {
            propId: "fan",
            boneName: "Bip01_R_Hand",
            triggerActions: ["book"],
          },
        ],
        { fan },
        "book",
      ),
    ).toEqual(["fan"]);
    expect(fan.visible).toBe(true);

    const stats = disposeThreeSubtree(group);
    expect(stats).toEqual({ geometries: 1, materials: 1 });
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(matSpy).toHaveBeenCalledTimes(1);
    expect(texSpy).toHaveBeenCalledTimes(1);
  });

  it("不知火背景仅在 book/book2 渐显，阴阳师分支独占渲染御灵选择器且切模自动释放旧模型", async () => {
    expect(computeShiranuiBackdropOpacity("idle", 0, 1)).toBe(0);
    expect(computeShiranuiBackdropOpacity("book", 0, 0.5)).toBe(0.5);
    expect(computeShiranuiBackdropOpacity("idle", 0.5, 1)).toBe(0);

    expect(resolveTotemVisibility("hidden", "cast")).toBe(false);
    expect(resolveTotemVisibility("cast-only", "idle")).toBe(false);
    expect(resolveTotemVisibility("cast-only", "cast")).toBe(true);
    expect(resolveTotemVisibility("companion", "idle")).toBe(true);

    const shiranuiRoot = new Group();
    const shiranuiGeo = new BufferGeometry();
    shiranuiRoot.add(new Mesh(shiranuiGeo, new MeshStandardMaterial()));
    const shiranuiDisposeSpy = vi.spyOn(shiranuiGeo, "dispose");

    const loader: Stage3DModelLoader = async (spec) => ({
      root: spec.branch === "shikigami" ? shiranuiRoot : new Group(),
      animations: [],
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <Stage3DStudio model={SHIKIGAMI_STAGE_MODELS[0]!} loader={loader} />,
      );
    });
    expect(host.textContent).toContain("式神舞台");
    expect(host.querySelector('[aria-label="阴阳师御灵伴随设置"]')).toBeNull();

    await act(async () => {
      root.render(
        <Stage3DStudio model={ONMYOJI_STAGE_MODELS[0]!} loader={loader} />,
      );
    });
    expect(shiranuiDisposeSpy).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("阴阳师舞台");
    expect(
      host.querySelector('[aria-label="阴阳师御灵伴随设置"]'),
    ).toBeTruthy();

    act(() => root.unmount());
    host.remove();
  });
});
