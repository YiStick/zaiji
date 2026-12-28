/** @file 桌宠透明窗点击穿透几何与菜单命中辅助：菜单安全包围盒、2D 立绘 `object-fit: contain` 包围盒与轮询退避步长。 */
import type { PetScene } from '../renderer/pet-scene';

/** 后端返回的窗口局部坐标与全屏休眠态；按键按住期间保持命中，避免拖拽中途丢失输入。 */
export interface PetPointer {
  /** 相对桌宠内容区的横坐标。 */
  x: number;
  /** 相对桌宠内容区的纵坐标。 */
  y: number;
  /** 当前鼠标主键是否处于按住态。 */
  pressed: boolean;
  /** 当前桌面是否被全屏应用或锁屏遮挡。 */
  fullscreen?: boolean;
}

/** 窗口内活跃采样间隔（毫秒）。 */
export const ACTIVE_POLL_MS = 40;
/** 窗内静置采样退避间隔（毫秒）。 */
export const STATIONARY_INSIDE_POLL_MS = 160;
/** 窗外移动退避间隔（毫秒）。 */
export const OUTSIDE_POLL_MS = 120;
/** 窗外静置退避间隔（毫秒）。 */
export const IDLE_OUTSIDE_POLL_MS = 240;
/** 全屏休眠检测轮询间隔（毫秒）。 */
export const FULLSCREEN_POLL_MS = 500;
/** 浮层菜单选择器，兼容 FanMenu、旧上下文菜单与任意 ARIA 菜单节点。 */
export const MENU_SELECTOR = '.z-fan-menu, .pet-context-menu, [role="menu"]';
/** 菜单包围盒外扩安全边距（像素），覆盖虚线外环、阴影与 hover 放大区域。 */
export const MENU_HIT_PADDING_PX = 10;

/** 轻量矩形边界结构。 */
export interface HitRect {
  /** 左边界横坐标（CSS 像素）。 */
  readonly left: number;
  /** 上边界纵坐标（CSS 像素）。 */
  readonly top: number;
  /** 右边界横坐标（CSS 像素）。 */
  readonly right: number;
  /** 下边界纵坐标（CSS 像素）。 */
  readonly bottom: number;
}

/**
 * 检查菜单覆盖范围；仅已打开且可见的菜单是模型以外的交互区域。
 * @param pointer 鼠标位置。
 * @returns 是否在菜单安全边界内。
 */
export function overMenu(pointer: Pick<PetPointer, 'x' | 'y'>): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>(MENU_SELECTOR)).some((menu) => {
    const { left, right, top, bottom } = menu.getBoundingClientRect();
    return (
      right > left &&
      bottom > top &&
      pointer.x >= left - MENU_HIT_PADDING_PX &&
      pointer.x <= right + MENU_HIT_PADDING_PX &&
      pointer.y >= top - MENU_HIT_PADDING_PX &&
      pointer.y <= bottom + MENU_HIT_PADDING_PX
    );
  });
}

/**
 * 判断新增 DOM 节点是否为浮层菜单或其宿主容器。
 * @param node 新增节点。
 * @returns 是否包含菜单节点。
 */
export function isMenuNode(node: Node): boolean {
  return (
    node instanceof HTMLElement &&
    (node.matches(MENU_SELECTOR) || node.querySelector(MENU_SELECTOR) !== null)
  );
}

/**
 * 根据连续窗外采样次数返回退避间隔。
 * @param streak 连续窗外次数。
 * @returns 毫秒间隔。
 */
export function outsideDelay(streak: number): number {
  return streak >= 4 ? IDLE_OUTSIDE_POLL_MS : streak >= 2 ? OUTSIDE_POLL_MS : ACTIVE_POLL_MS;
}

/**
 * 计算 2D 静态立绘回退模式下的实际命中包围盒：按 `object-fit: contain` 收窄左右透明留白，防止整窗吞噬桌面点击。
 * @param target 立绘元素或其宿主容器。
 * @returns 实际角色可交互矩形边界。
 */
export function resolveFallbackHitRect(target: HTMLElement): HitRect {
  const box = target.getBoundingClientRect();
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  if (w <= 0 || h <= 0) return box;
  const img = target instanceof HTMLImageElement ? target : target.querySelector('img');
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const rw = img.naturalWidth * scale;
    const rh = img.naturalHeight * scale;
    const left = box.left + (w - rw) / 2;
    const top = box.top + (h - rh) / 2;
    return { left, top, right: left + rw, bottom: top + rh };
  }
  if (w > h * 1.15) {
    const portraitW = Math.min(w, h * 0.72);
    const left = box.left + (w - portraitW) / 2;
    return { left, top: box.top, right: left + portraitW, bottom: box.bottom };
  }
  return box;
}

/**
 * 带 250ms 超时兜底执行 3D 场景像素级 Alpha 命中检测，回调触发后立即清除定时器防交错。
 * @param scene 3D 桌宠场景。
 * @param localX 相对画布左边缘横坐标。
 * @param localY 相对画布顶边缘纵坐标。
 * @param onHit 命中结果异步处理回调。
 * @returns 本次检测与穿透应用完成任务。
 */
export function runSceneHitTest(
  scene: PetScene,
  localX: number,
  localY: number,
  onHit: (visible: boolean) => Promise<void>,
): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = (): void => {
      if (!settled) ((settled = true), clearTimeout(guardTimer), resolve());
    };
    const guardTimer = setTimeout(done, 250);
    scene.hitTest(localX, localY, (visible) => {
      if (settled) return;
      clearTimeout(guardTimer);
      void onHit(visible).finally(done);
    });
  });
}
