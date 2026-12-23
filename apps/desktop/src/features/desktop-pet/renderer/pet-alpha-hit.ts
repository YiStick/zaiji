/** @file 在渲染后采样鼠标下的一个真实像素；透明空隙不因矩形画布而遮挡桌面。 */
import type { WebGLRenderer } from 'three';

/** 相对于画布的 CSS 像素坐标和该采样点的反馈。 */
interface HitRequest {
  /** 画布局部横纵坐标。 */
  x: number;
  y: number;
  /** true 表示该处有实际可见的模型像素。 */
  reply: (visible: boolean) => void;
}

/**
 * 创建命中采样器；只读取一个 RGBA 像素，不复制整幅画面。
 * @param canvas 角色专用透明画布。
 * @param renderer 当前场景渲染器，采样须紧跟绘制调用。
 * @returns 提交采样和绘制后取样方法。
 */
export function createPetAlphaHit(canvas: HTMLCanvasElement, renderer: WebGLRenderer) {
  /** request 保留最新鼠标位置；pixel 复用单像素缓冲区避免逐帧分配。 */
  let request: HitRequest | undefined;
  const pixel = new Uint8Array(4);
  return {
    /** 当前帧是否存在尚未采样的鼠标命中请求。@returns 有待测点返回 true。 */
    pending(): boolean {
      return request !== undefined;
    },
    /** 提交下一次帧采样。@param x 横坐标。@param y 纵坐标。@param reply 命中反馈。@returns 无返回值。 */
    request(x: number, y: number, reply: (visible: boolean) => void): void {
      const prev = request;
      request = { x, y, reply };
      if (prev) prev.reply(false);
    },
    /** 渲染暂停、异常或销毁时立即结清挂起采样，防止穿透轮询永久死锁。@returns 无返回值。 */
    cancel(): void {
      const prev = request;
      request = undefined;
      if (prev) prev.reply(false);
    },
    /** 在绘制完成、默认帧缓冲尚未清除时检测。@returns 本次检测命中不透明像素时返回 true。 */
    sample(): boolean {
      if (!request) return false;
      /** current 为本次待测位置；width、height 为画布的 CSS 尺寸。 */
      const current = request;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      request = undefined;
      if (current.x < 0 || current.y < 0 || current.x >= width || current.y >= height) {
        current.reply(false);
        return false;
      }
      /** gl、x、y 将 CSS 坐标转换为实际绘制缓冲区的左下原点坐标。 */
      const gl = renderer.getContext();
      const x = Math.floor((current.x / width) * gl.drawingBufferWidth);
      const y =
        gl.drawingBufferHeight - 1 - Math.floor((current.y / height) * gl.drawingBufferHeight);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const visible = pixel[3] > 16;
      current.reply(visible);
      return visible;
    },
  };
}
