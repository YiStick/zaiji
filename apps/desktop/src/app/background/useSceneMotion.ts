/** @file 根据页面可见性、系统动态偏好与全局重负载真源自动暂停壁纸装饰。 */
import { useEffect, useState } from 'react';
import { useLaunchWorkload } from '../../shared/hooks/useLaunchWorkload';
import { useAppearanceStore } from '../../shared/stores/appearance-store';
import { useWorkloadStore } from '../../shared/stores/workload-store';

/** 管理壁纸运镜和装饰层的播放边界。@returns 是否暂停全部背景动画。 */
export function useSceneMotion(): boolean {
  /** launching 与 workload 期间保留背景画面，只暂停额外动态。 */
  const launching = useLaunchWorkload();
  const workload = useWorkloadStore();
  const appearance = useAppearanceStore();
  /** paused 表示页面隐藏或用户要求减少动态效果。 */
  const [paused, setPaused] = useState(
    () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    /** motion 监听当前系统偏好；不修改用户的真实设置。 */
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    /** 同步浏览器状态，恢复时由 CSS 从暂停位置续播。@returns 无返回值。 */
    function sync(): void {
      setPaused(document.hidden || motion.matches);
    }
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return paused || launching || workload.pauseAmbientEffects || appearance.bannerMode === 'off';
}
