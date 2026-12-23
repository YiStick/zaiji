/** @file 验证 @zaiji/ui 源码直出出口及上游 @zaiji/logger 链接可用。 */
import { describe, expect, it } from "vitest";
import { UI_PACKAGE_ID, UI_UPSTREAM_LOGGER } from "../src/index.ts";

describe("@zaiji/ui 包骨架", () => {
  it("暴露稳定的具名包标识并连通 @zaiji/logger", () => {
    expect(UI_PACKAGE_ID).toBe("@zaiji/ui");
    expect(UI_UPSTREAM_LOGGER).toBe("@zaiji/logger");
  });
});
