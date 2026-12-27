/** @file 原生 WebGL 上下文安全释放工具（兼容 React StrictMode 同步重挂载与真实卸载强制释放）。 */

/** 具备最小释放接口的 WebGL 渲染器契约。 */
export interface ReleasableWebGLRenderer {
  dispose: () => void;
  forceContextLoss?: () => void;
}

/**
 * 立即释放 Three.js 渲染器内部资源，并在下一微任务对已脱离 DOM 的画布调用 forceContextLoss() 回收浏览器 WebGL 上下文槽位。
 * 若画布仍连接在文档中（如 React StrictMode 开发态同步卸载后立即重挂载同一 canvas），则跳过 forceContextLoss 以防误杀在用上下文。
 * @param canvas 绑定该渲染器的画布节点。
 * @param renderer 待销毁的 Three.js 渲染器实例。
 */
export function releaseRendererContext(
  canvas: HTMLCanvasElement,
  renderer: ReleasableWebGLRenderer,
): void {
  renderer.dispose();
  queueMicrotask(() => {
    if (!canvas.isConnected) {
      renderer.forceContextLoss?.();
    }
  });
}
