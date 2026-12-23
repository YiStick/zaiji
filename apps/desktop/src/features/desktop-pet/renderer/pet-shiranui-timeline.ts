/** @file 对蝶步韶华的原版关键帧做线性采样，时间来自骨骼片段。 */
import { LinearInterpolant, SRGBColorSpace, type MeshBasicMaterial } from 'three';

/** book2 的 fx_idle 与 fx_book2 标注位置，单位秒。 */
export const shiranuiLanternCue = 0.0010399999;
export const shiranuiMoonCue = 1.0062;
/** 水平相机下将水面倾斜 15 度，保留原版月面与水波的浅椭圆投影。 */
export const shiranuiWaterTilt = Math.PI / 12;

/** @param keys 归一化时间与标量关键帧。@param time 当前进度。@returns 插值值，轨道外保持端点。 */
export function sampleShiranuiTrack(
  keys: readonly (readonly [number, number])[],
  time: number,
): number {
  /** next 定位包含当前时间的右端关键帧。 */
  const next = keys.findIndex(([at]) => at >= time);
  if (next < 0) return keys[keys.length - 1][1];
  if (next === 0) return keys[0][1];
  /** from/to 为关键帧时间，left/right 为对应值。 */
  const [from, left] = keys[next - 1];
  const [to, right] = keys[next];
  return left + ((time - from) / (to - from)) * (right - left);
}

/** @param keys 原版归一化时间及 8 位 ARGB。@returns 将颜色轨道写入贴图材质的采样方法。 */
export function createShiranuiColorTrack(
  keys: readonly (readonly [number, number, number, number, number])[],
) {
  /** track 在游戏贴图的色彩空间内插值，写入 Three 时再转换为线性颜色。 */
  const track = new LinearInterpolant(
    Float32Array.from(keys.map(([at]) => at)),
    Float32Array.from(keys.flatMap(([, ...argb]) => argb)),
    4,
  );
  /** @param material 当前图层材质。@param progress 生命周期进度。@param opacity 动作权重。@returns 无返回值。 */
  return (material: MeshBasicMaterial, progress: number, opacity: number): void => {
    /** 原版轨道以 A、R、G、B 顺序存储分量。 */
    const [alpha, red, green, blue] = track.evaluate(progress);
    material.color.setRGB(red / 255, green / 255, blue / 255, SRGBColorSpace);
    material.opacity = (alpha / 255) * opacity;
  };
}
