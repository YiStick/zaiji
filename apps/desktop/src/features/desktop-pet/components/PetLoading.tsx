/** @file 用纯 CSS 微光表示桌宠唤醒状态，模型首帧就绪后平滑退场，不额外加载图片。 */
import '../styles/pet-loading.css';

/** 唤醒提示仅反映模型加载生命周期。 */
interface PetLoadingProps {
  /** 首帧已完成或加载已失败时结束提示。 */
  finished: boolean;
}

/** 展示轻量微光与加载文字。@param props 是否结束加载。@returns 可访问的唤醒提示。 */
export function PetLoading({ finished }: PetLoadingProps) {
  return (
    <span
      className={`pet-loading ${finished ? 'pet-loading-finished' : ''}`}
      role="status"
      aria-hidden={finished}
    >
      <span className="pet-loading-glow" aria-hidden="true" />
      <span className="pet-loading-caption">正在唤醒…</span>
    </span>
  );
}
