/** @file 验证内置晴明 GLB 摘要校验、GLB 解析器、特效装饰与轨道相机交互。 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import {
  SHIKIGAMI_STAGE_MODELS,
  createFetchGlbLoader,
  createStageSceneDecor,
  parseGlbArrayBuffer,
} from "../src/index.ts";
import {
  applySubtreeWireframe,
  attachOrbitCamera,
} from "../src/shared/viewport-orbit.ts";

function createMinimalValidGlb(): ArrayBuffer {
  const jsonStr = JSON.stringify({
    asset: { version: "2.0" },
    scenes: [{ nodes: [] }],
    scene: 0,
  });
  const paddedJson = jsonStr.padEnd(Math.ceil(jsonStr.length / 4) * 4, " ");
  const jsonBytes = new TextEncoder().encode(paddedJson);
  const totalLen = 12 + 8 + jsonBytes.byteLength;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, jsonBytes.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buf, 20).set(jsonBytes);
  return buf;
}

describe("@zaiji/stage3d GLB 解析、场景装饰与轨道相机核验", () => {
  it("内置 seimei-child.glb 满足校验，parseGlbArrayBuffer 与 createFetchGlbLoader 正常解析", async () => {
    const glbPath = resolve(
      import.meta.dirname,
      "../assets/seimei/seimei-child.glb",
    );
    const raw = readFileSync(glbPath);
    expect(raw.subarray(0, 4).toString("ascii")).toBe("glTF");
    expect(raw.byteLength).toBe(3935772);
    expect(createHash("sha256").update(raw).digest("hex")).toBe(
      "23c36b944f12b63da1068a0c2b75472257a438c1a30a0158721c14ac923b1b27",
    );

    const miniGlb = createMinimalValidGlb();
    const parsed = await parseGlbArrayBuffer(miniGlb);
    expect(parsed.root).toBeTruthy();

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(
      async () => new Response(miniGlb, { status: 200 }),
    ) as typeof fetch;
    try {
      const fetchLoader = createFetchGlbLoader({
        "shiranui-butterfly": "/mock/shira.glb",
      });
      const loaded = await fetchLoader(
        SHIKIGAMI_STAGE_MODELS[0]!,
        new AbortController().signal,
      );
      expect(loaded.root).toBeTruthy();
    } finally {
      globalThis.fetch = origFetch;
    }

    const scene = new Scene();
    const decor = createStageSceneDecor(scene, 10);
    decor.update({
      dt: 0.03,
      activeAction: "book2",
      backdropOpacity: 0.8,
      totemVisible: true,
      particlesEnabled: true,
    });
    decor.update({
      dt: 0.03,
      activeAction: "doumao",
      backdropOpacity: 0,
      totemVisible: false,
      particlesEnabled: false,
    });
    decor.dispose();

    const grp = new Group();
    const mesh = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
    grp.add(mesh);
    applySubtreeWireframe(grp, true);
    expect(mesh.material.wireframe).toBe(true);

    const canvas = document.createElement("canvas");
    const orbit = attachOrbitCamera(
      canvas,
      new PerspectiveCamera(35, 1, 0.1, 200),
      new Vector3(0, 4, 0),
      14,
    );
    canvas.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 10, clientY: 10 }),
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 40, clientY: 20 }),
    );
    window.dispatchEvent(new PointerEvent("pointerup"));
    orbit.rotateAuto(0.2);
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
    orbit.reset();
    orbit.dispose();
  });
});
