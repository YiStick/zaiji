/** @file 以透明图鉴原图及游戏动作展示契灵，按可见状态控制动画开销。 */
import { useEffect, useRef, useState } from 'react';
import { AssetImage } from '../../../shared/components/AssetImage';

/** HunlingArtwork 的输入与交互契约，各字段保留业务说明。 */
interface HunlingArtworkProps {
  image: string;
  shiny: boolean;
}

/**
 * 在可见区域播放绮彩动画，离屏、窗口隐藏或减少动态效果时显示透明静态帧。
 * @param props 素材路径前缀及是否为绮彩。
 * @returns 装饰性契灵图像。
 */
export function HunlingArtwork({ image, shiny }: HunlingArtworkProps) {
  /** artwork 为可见性观察目标；near、visible 和 reduced 控制动画是否播放。 */
  const artwork = useRef<HTMLPictureElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined');
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  );
  useEffect(() => {
    if (!shiny) return undefined;
    /** motion 与 observer 分别监听系统动态偏好和卡片可见范围。 */
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion?.matches ?? false);
    const updateVisibility = () => setVisible(document.visibilityState !== 'hidden');
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(
            (entries) => setNear(entries.some((entry) => entry.isIntersecting)),
            { rootMargin: '100px' },
          );
    if (artwork.current) observer?.observe(artwork.current);
    motion?.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      observer?.disconnect();
      motion?.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, [shiny]);
  /** src 使用原生透明 WebP 动画；其余状态使用游戏原图或透明静态帧。 */
  const src = shiny
    ? `${image}-shiny-transparent.${near && visible && !reduced ? 'webp' : 'png'}`
    : `${image}-game.png`;
  return (
    <picture className="hunling-art" ref={artwork} aria-hidden="true">
      <AssetImage src={src} alt="" loading="lazy" decoding="async" />
    </picture>
  );
}
