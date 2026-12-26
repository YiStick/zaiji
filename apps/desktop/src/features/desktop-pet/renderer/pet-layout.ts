/** @file 收紧桌宠视图并将台词锚定到头部，缓存容器尺寸与量化坐标以消除每帧重排。 */
import { Vector3, type Object3D, type OrthographicCamera } from 'three';

/**
 * 按固定世界单位对应的屏幕像素设置相机，横向空间只容纳展开动作，不改变人物大小。
 * @param camera 桌宠正交相机。
 * @param width 画布 CSS 宽度。
 * @param height 画布 CSS 高度。
 * @param floorMargin 从脚底到画布下边缘的世界单位，可为舞蹈倒影预留空间。
 * @returns 无返回值。
 */
export function fitPetCamera(
  camera: OrthographicCamera,
  width: number,
  height: number,
  floorMargin = 1.5,
): void {
  /** 以原画布 364 像素对应四十世界单位为基准，固定所有动作的像素比例。 */
  const halfWidth = (20 * width) / 364;
  const halfHeight = (20 * height) / 364;
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.position.set(0, halfHeight - floorMargin, 50);
  camera.lookAt(0, halfHeight - floorMargin, 0);
  camera.updateProjectionMatrix();
}

/** 台词头部锚点控制器：包含每帧坐标更新与卸载期 ResizeObserver 断开句柄。 */
export interface PetSpeechAnchorHandle {
  /** 随头部世界坐标同步气泡位置 CSS 变量。 */
  readonly update: () => void;
  /** 断开画布与根节点尺寸观察器并释放闭包引用。 */
  readonly dispose: () => void;
}

const NOOP_SPEECH_ANCHOR: PetSpeechAnchorHandle = {
  update: () => {},
  dispose: () => {},
};

/**
 * 创建台词头部锚点，缓存尺寸并按 0.5px 量化写入 CSS 变量，避免每帧强制重排与重复样式重算。
 * @param canvas 角色画布。
 * @param model 已加载的原版骨骼模型。
 * @param camera 完成绘制的场景相机。
 * @returns 包含每帧更新方法与观察器清理句柄的对象。
 */
export function createPetSpeechAnchor(
  canvas: HTMLCanvasElement,
  model: Object3D,
  camera: OrthographicCamera,
): PetSpeechAnchorHandle {
  const root = canvas.closest<HTMLElement>('.desktop-pet');
  const head = model.getObjectByName('bip01_head');
  const point = new Vector3();
  if (!root || !head) return NOOP_SPEECH_ANCHOR;
  const character = canvas.parentElement;

  /** 缓存容器和画布尺寸；尺寸变化时经 ResizeObserver 刷新，避免每帧回读布局。 */
  let metrics = {
    canvasW: canvas.clientWidth,
    canvasH: canvas.clientHeight,
    offsetL: character?.offsetLeft ?? 0,
    offsetT: character?.offsetTop ?? 0,
    rootW: root.clientWidth,
    rootH: root.clientHeight,
  };
  const syncMetrics = (): void => {
    metrics = {
      canvasW: canvas.clientWidth,
      canvasH: canvas.clientHeight,
      offsetL: character?.offsetLeft ?? 0,
      offsetT: character?.offsetTop ?? 0,
      rootW: root.clientWidth,
      rootH: root.clientHeight,
    };
  };
  let observer: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(syncMetrics);
    observer.observe(canvas);
    observer.observe(root);
  }

  let lastX = '';
  let lastY = '';

  return {
    update: () => {
      if (metrics.canvasW === 0 || metrics.rootW === 0) syncMetrics();
      head.getWorldPosition(point);
      point.y += 3;
      point.project(camera);
      const x = ((point.x + 1) * metrics.canvasW) / 2 + metrics.offsetL;
      const y = ((1 - point.y) * metrics.canvasH) / 2 + metrics.offsetT - 24;
      const clampedX = Math.max(148, Math.min(x, metrics.rootW - 148));
      const clampedY = Math.max(70, Math.min(y, metrics.rootH - 50));
      const nextX = `${(Math.round(clampedX * 2) / 2).toFixed(1)}px`;
      const nextY = `${(Math.round(clampedY * 2) / 2).toFixed(1)}px`;
      if (nextX !== lastX) {
        lastX = nextX;
        root.style.setProperty('--pet-speech-x', nextX);
      }
      if (nextY !== lastY) {
        lastY = nextY;
        root.style.setProperty('--pet-speech-y', nextY);
      }
    },
    dispose: () => {
      observer?.disconnect();
      observer = undefined;
    },
  };
}
