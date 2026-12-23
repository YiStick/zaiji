/** @file 无 GPU 测试环境的渲染器替身，保留相机和释放操作的观测点。 */
import type { Camera, Object3D } from 'three';
/** 场景测试观察接口。 */
interface RendererCalls {
  /** 记录调用次数。 */ ratio: (value: number) => void;
  render: (scene: Object3D, camera: Camera) => void;
  /** 异步编译可由场景测试延迟或拒绝。 */
  compile?: () => Promise<unknown>;
  dispose: () => void;
  release: () => void;
  /** 相机投影快照。 */ projections: number[][];
}
/** 创建替身类。@param actual 原始 Three 模块。@param gpu 观察接口。@returns 渲染器构造器。 */
export function mockRenderer(actual: typeof import('three'), gpu: RendererCalls) {
  return class {
    /** 测试硬件能力；真实 MSAA 效果由浏览器验收。 */
    capabilities = { maxTextureSize: 8192, maxSamples: 4, getMaxAnisotropy: () => 16 };
    /** 隔离离屏 GPU 目标切换。@returns 无返回值。 */
    setRenderTarget() {}
    /** 默认从原生画布开始绘制。@returns 空目标。 */
    getRenderTarget() {
      return null;
    }
    /** 模拟实际启用的四重采样默认帧缓冲。@returns 上下文能力。 */
    getContext() {
      return { SAMPLES: 32937, getParameter: () => 4 };
    }
    /** 返回实际抗锯齿标志。@returns 上下文属性。 */
    getContextAttributes() {
      return { antialias: true };
    }
    /** 清屏设置由真实浏览器验收。@returns 无返回值。 */
    setClearColor() {}
    /** 模拟在背景与主体之间清理深度缓冲。@returns 无返回值。 */
    clearDepth() {}
    /** 像素比设置由真实浏览器验收。@returns 无返回值。 */
    setPixelRatio(value: number) {
      gpu.ratio(value);
    }
    /** 尺寸设置不创建真实 GPU。@returns 无返回值。 */
    setSize() {}
    /** 模拟异步着色器就绪；真实编译性能由客户端验收。@returns 编译任务。 */
    compileAsync() {
      return gpu.compile?.() ?? Promise.resolve();
    }
    /** 贴图上传在独立回归中检查，不调用真实 GPU。@returns 无返回值。 */
    initTexture() {}
    /** 记录绘制次数。@returns 无返回值。 */
    render(scene: Object3D, camera: Camera) {
      gpu.render(scene, camera);
      if (camera instanceof actual.OrthographicCamera && camera.far === 200)
        gpu.projections.push(camera.projectionMatrix.toArray());
    }
    /** 记录渲染器释放。@returns 无返回值。 */
    dispose() {
      gpu.dispose();
    }
    /** 记录上下文释放。@returns 无返回值。 */
    forceContextLoss() {
      gpu.release();
    }
  };
}
