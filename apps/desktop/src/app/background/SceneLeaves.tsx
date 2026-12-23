/** @file 以独立矢量红叶提供远中近三层飘落物，保持人物原画不变。 */
import type { CSSProperties } from 'react';

/** 单片红叶的横向漂移参数，交给 CSS 合成动画消费。 */
interface LeafStyle extends CSSProperties {
  /** --leaf-drift 是本轮落叶的水平移动距离。 */
  '--leaf-drift': string;
}

/** 固定粒子布局避免重渲染或切换主题时重新随机、跳动。 */
const leaves = Array.from({ length: 24 }, (_, index) => {
  /** depth 区分远中近；duration、style 固定每片叶子的速度、起点及错峰时间。 */
  const depth = index % 3;
  const duration = 28 - depth * 5 + (index % 5);
  const style: LeafStyle = {
    left: `${(index * 37 + 11) % 100}%`,
    width: 8 + depth * 7,
    height: 8 + depth * 7,
    opacity: 0.28 + depth * 0.19,
    animationDuration: `${duration}s`,
    animationDelay: `${-index * 3.7}s`,
    '--leaf-drift': `${(index % 2 ? 1 : -1) * (60 + depth * 55)}px`,
  };
  return {
    id: index,
    depth,
    style,
    turn: { animationDuration: `${4 + (index % 3)}s`, animationDelay: `${-index}s` },
  };
});

/** 展示不接收输入的落叶装饰，未增加图片文件。@returns 三层独立飘落红叶。 */
export function SceneLeaves() {
  return (
    <div className="scene-leaves">
      {leaves.map((leaf) => (
        <span
          className={`scene-leaf scene-leaf-depth-${leaf.depth}`}
          style={leaf.style}
          key={leaf.id}
        >
          <svg viewBox="-12 -12 24 24" style={leaf.turn} focusable="false">
            <path
              fill={leaf.depth === 0 ? '#b55a7c' : leaf.depth === 1 ? '#d47194' : '#b93966'}
              d="M0-11 2-5 6-7 5-2 11-3 7 2 8 6 2 5 1 11-1 11-2 5-8 6-7 2-11-3-5-2-6-7-2-5Z"
            />
            <path
              d="M0 9V-7M0 2 6-2M0 1-5-3"
              fill="none"
              stroke="#f2c7c1"
              strokeWidth=".5"
              opacity=".6"
            />
          </svg>
        </span>
      ))}
    </div>
  );
}
