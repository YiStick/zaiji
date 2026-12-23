/** @file 验证 @zaiji/stage3d GLB 异常中止、材质数组去重回收与 studio-model 纯函数分支。 */
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  ONMYOJI_CHARACTER_BUNDLES,
  SHIKIGAMI_STAGE_MODELS,
  createFetchGlbLoader,
  disposeThreeSubtree,
  parseGlbArrayBuffer,
  syncActionPropsOnBones,
} from "../src/index.ts";
import { applySubtreeWireframe } from "../src/shared/viewport-orbit.ts";
import {
  buildActiveModelSpec,
  matchStudioDialogue,
  resolveActiveHeroAndSkin,
  resolveBranchSceneFlags,
  resolveStudioPreviewState,
} from "../src/studio-model.ts";

describe("@zaiji/stage3d GLB 加载异常与状态派生纯函数分支", () => {
  it("覆盖 GLB 错误中止分支、材质数组去重回收、挂件缺省骨骼与 studio-model 分支", async () => {
    await expect(parseGlbArrayBuffer(new ArrayBuffer(4))).rejects.toThrow();

    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(
        async () => new Response("nope", { status: 404 }),
      ) as typeof fetch;
      const badLoader = createFetchGlbLoader();
      await expect(
        badLoader(
          { ...SHIKIGAMI_STAGE_MODELS[0]!, glbUrl: "plain.glb" },
          new AbortController().signal,
        ),
      ).rejects.toThrow("404");

      const ctrl = new AbortController();
      globalThis.fetch = vi.fn(async () => {
        ctrl.abort();
        return new Response(new ArrayBuffer(8), { status: 200 });
      }) as typeof fetch;
      await expect(
        badLoader(
          { ...SHIKIGAMI_STAGE_MODELS[0]!, glbUrl: "plain.glb" },
          ctrl.signal,
        ),
      ).rejects.toThrow("已取消");
    } finally {
      globalThis.fetch = origFetch;
    }

    const grp = new Group();
    const sharedGeo = new BoxGeometry(1, 1, 1);
    const sharedMat = new MeshStandardMaterial();
    grp.add(
      new Mesh(sharedGeo, [sharedMat, sharedMat]),
      new Mesh(sharedGeo, sharedMat),
      new Object3D(),
    );
    applySubtreeWireframe(grp, false);
    expect(disposeThreeSubtree(grp)).toEqual({ geometries: 1, materials: 1 });

    const rig = new Object3D();
    const hand = new Object3D();
    hand.name = "R_Hand";
    rig.add(hand);
    const fan = new Object3D();
    hand.add(fan);
    expect(
      syncActionPropsOnBones(
        rig,
        [
          { propId: "missing", boneName: "R_Hand", triggerActions: ["book"] },
          { propId: "fan", boneName: "R_Hand", triggerActions: ["book"] },
          { propId: "fan", boneName: "No_Bone", triggerActions: ["book"] },
        ],
        { fan },
        "book",
      ),
    ).toEqual(["fan"]);

    expect(
      resolveActiveHeroAndSkin("shikigami", "unknown", "unknown").hero.id,
    ).toBe("shiranui");
    expect(
      resolveActiveHeroAndSkin("onmyoji", "unknown", "unknown").hero.id,
    ).toBe("seimei");
    const bareHero = {
      ...ONMYOJI_CHARACTER_BUNDLES[0]!,
      defaultTotemId: undefined,
      supportedTotemIds: undefined,
    };
    const onmyojiSpec = buildActiveModelSpec(
      undefined,
      bareHero,
      bareHero.skins[0]!,
    );
    expect(
      onmyojiSpec?.branch === "onmyoji" && onmyojiSpec.defaultTotemId,
    ).toBe("shinryu");
    expect(resolveStudioPreviewState("downloading", false, true, "ready")).toBe(
      "downloading",
    );
    expect(resolveStudioPreviewState(null, true, true, "loading")).toBe(
      "loading",
    );
    expect(resolveStudioPreviewState(null, true, true, "error")).toBe("error");
    expect(
      matchStudioDialogue({ text: "", tag: "" }, undefined, "idle", true, []),
    ).toBeNull();
    expect(matchStudioDialogue(null, undefined, "idle", false, [])).toBeNull();
    expect(matchStudioDialogue(null, undefined, "idle", true, [])).toBeNull();
    expect(
      matchStudioDialogue(null, SHIKIGAMI_STAGE_MODELS[0], "book", true, [])
        ?.text,
    ).toContain("共舞");
    expect(
      matchStudioDialogue(null, SHIKIGAMI_STAGE_MODELS[0], "unknown", true, []),
    ).toBeNull();
    expect(
      resolveBranchSceneFlags(
        "shikigami",
        "shiranui-lantern-moon",
        "always",
        "hidden",
        "idle",
      ).backdropOpacity,
    ).toBe(1);
    expect(
      resolveBranchSceneFlags("shikigami", "none", "always", "hidden", "book")
        .backdropOpacity,
    ).toBe(0);
  });
});
