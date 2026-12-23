/** @file 验证 @zaiji/asset-extractor 开发态隔离契约与内部入口可用。 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ASSET_EXTRACTOR_PACKAGE_ID } from "../src/cli/index.ts";

describe("@zaiji/asset-extractor 包骨架", () => {
  it("锁定 private: true 且 exports 为空对象，物理阻断外部运行态包导入", () => {
    const raw: unknown = JSON.parse(
      readFileSync(resolve(import.meta.dirname, "../package.json"), "utf8"),
    );
    expect(ASSET_EXTRACTOR_PACKAGE_ID).toBe("@zaiji/asset-extractor");
    expect(raw).toMatchObject({ private: true, exports: {} });
  });
});
