/** @file 在每个 DOM 组件测试结束后统一卸载 React 树，避免调度回调越过 jsdom 生命周期边界。 */
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
