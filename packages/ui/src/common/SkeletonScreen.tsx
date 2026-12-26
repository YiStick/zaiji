/** @file 8 预设异步同构骨架屏控制器（150ms 防闪延迟 + 240ms 最短驻留，CLS=0）。 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  renderSkeletonPresetBody,
  type SkeletonPreset,
} from "./skeleton-presets.tsx";

export type { SkeletonPreset } from "./skeleton-presets.tsx";

/** SkeletonScreen 组件属性。 */
export interface SkeletonScreenProps {
  /** 骨架结构预设类型，默认 'card-grid'。 */
  readonly preset?: SkeletonPreset;
  /** 受控加载中状态，默认 true。 */
  readonly loading?: boolean;
  /** 显现延迟阈值毫秒数（小于该时长完成的缓存读取零闪烁），默认 150ms（传 0 立即显现）。 */
  readonly delayMs?: number;
  /** 一旦显现后的最短驻留毫秒数，默认 240ms。 */
  readonly minDurationMs?: number;
  /** 列表或卡片重复单元数量，默认 4。 */
  readonly count?: number;
  /** 省电或重负载静态实色模式。 */
  readonly staticMode?: boolean;
  /** 无障碍状态播报文案。 */
  readonly label?: string;
  /** loading 结束后的真实业务视图。 */
  readonly children?: ReactNode;
}

/** 渲染带防闪双阈值与无障碍语义的复合骨架屏。 */
export function SkeletonScreen({
  preset = "card-grid",
  loading = true,
  delayMs = 150,
  minDurationMs = 240,
  count = 4,
  staticMode = false,
  label = "正在加载界面数据",
  children,
}: SkeletonScreenProps) {
  const [visible, setVisible] = useState<boolean>(
    () => loading && delayMs <= 0,
  );
  const shownAtRef = useRef<number | null>(
    loading && delayMs <= 0 ? Date.now() : null,
  );

  useEffect(() => {
    if (loading) {
      if (visible) return undefined;
      if (delayMs <= 0) {
        shownAtRef.current = Date.now();
        setVisible(true);
        return undefined;
      }
      const timer = setTimeout(() => {
        shownAtRef.current = Date.now();
        setVisible(true);
      }, delayMs);
      return () => clearTimeout(timer);
    }

    if (!visible) return undefined;
    const elapsed = shownAtRef.current
      ? Date.now() - shownAtRef.current
      : minDurationMs;
    const remain = Math.max(0, minDurationMs - elapsed);
    if (remain <= 0) {
      shownAtRef.current = null;
      setVisible(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      shownAtRef.current = null;
      setVisible(false);
    }, remain);
    return () => clearTimeout(timer);
  }, [loading, delayMs, minDurationMs, visible]);

  if (loading && !visible) return null;
  if (!loading && !visible) return <>{children}</>;

  return (
    <div role="status" aria-busy="true" aria-live="polite" aria-label={label}>
      {renderSkeletonPresetBody(preset, count, staticMode)}
    </div>
  );
}
