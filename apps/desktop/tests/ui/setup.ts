/** @file 为组件测试配置独立的内存数据库与对话框支持。 */
import { cleanup, configure } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';

/** 放宽异步查询超时以吸收 CI 覆盖率与惰性路由冷编译抖动，正常用例就绪即返回不增耗时。 */
configure({ asyncUtilTimeout: process.env.CI ? 15_000 : 6_000 });

/** 模拟系统减少动态效果设置，避免普通组件测试启动背景动效。 */
Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});
HTMLMediaElement.prototype.pause = () => {};

/** jsdom 没有实际布局；组件仍执行尺寸观察与释放，像素结果交由浏览器回归。 */
if (!globalThis.ResizeObserver) {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      /** 接收观察节点，不伪造布局像素。 */
      observe() {}
      /** 解除单个观察，不影响真实业务数据。 */
      unobserve() {}
      /** 组件卸载可正常释放。 */
      disconnect() {}
    },
  });
}
/** 仅模拟日历内部滚动接口；滚动位置在真实网页中验证。 */
if (!HTMLElement.prototype.scrollTo)
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    writable: true,
    value: () => {},
  });

/** 每个测试结束后卸载组件，避免事件与界面状态互相干扰。 */
afterEach(() => cleanup());

/** jsdom 不实现原生模态对话框，仅模拟打开与关闭状态。 */
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}
