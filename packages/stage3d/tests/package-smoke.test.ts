/** @file 验证 @zaiji/stage3d 懒加载公开出口及上游依赖链接可用。 */
import { describe, expect, it } from "vitest";
import { STAGE3D_PACKAGE_ID, STAGE3D_UPSTREAMS } from "../src/index.ts";

describe("@zaiji/stage3d 包骨架", () => {
  it("暴露稳定的包标识并连通上游基础包", () => {
    expect(STAGE3D_PACKAGE_ID).toBe("@zaiji/stage3d");
    expect(STAGE3D_UPSTREAMS).toEqual(["@zaiji/logger", "@zaiji/ui"]);
  });
});
