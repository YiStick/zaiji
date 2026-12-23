/** @file 验证 @zaiji/logger 源码直出出口可用。 */
import { describe, expect, it } from "vitest";
import { LOGGER_PACKAGE_ID } from "../src/index.ts";

describe("@zaiji/logger 包骨架", () => {
  it("暴露稳定的具名包标识", () => {
    expect(LOGGER_PACKAGE_ID).toBe("@zaiji/logger");
  });
});
