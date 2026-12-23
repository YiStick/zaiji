/** @file 验证 @zaiji/game-assets 源码直出出口及上游依赖链接可用。 */
import { describe, expect, it } from "vitest";
import { GAME_ASSETS_PACKAGE_ID, GAME_ASSETS_UPSTREAMS } from "../src/index.ts";
import { GAME_ASSETS_VITE_ENTRY_ID } from "../src/vite/index.ts";

describe("@zaiji/game-assets 包骨架", () => {
  it("暴露稳定的主出口与 Vite 构建出口", () => {
    expect(GAME_ASSETS_PACKAGE_ID).toBe("@zaiji/game-assets");
    expect(GAME_ASSETS_UPSTREAMS).toEqual(["@zaiji/logger", "@zaiji/ui"]);
    expect(GAME_ASSETS_VITE_ENTRY_ID).toBe("@zaiji/game-assets/vite");
  });
});
