/** @file 为状态和结果交互用例构造完整的批量就绪快照，不创建或测量真实窗口。 */
import type { InstanceReadiness } from '../../src/features/multi-launch/services/instance-readiness';

/** 根据测试内的活动实例生成快照；几何交互测试继续提供自己的真实模拟坐标。
 * @param ids 原生命令传入的未知标识列表，错误夹具立即报错。
 * @param active 测试中已经创建且主窗口出现的实例。
 * @returns 按请求顺序排列的固定客户区模拟快照。
 */
export function instanceReadinessFixture(
  ids: unknown,
  active: ReadonlySet<string>,
): InstanceReadiness[] {
  if (!Array.isArray(ids) || !ids.every((id): id is string => typeof id === 'string'))
    throw new Error('就绪夹具缺少实例标识');
  return ids.map((id) => ({
    id,
    status: { pid: active.has(id) ? 123 : null, running: active.has(id), recovered: false },
    ready: active.has(id),
    geometry: active.has(id)
      ? {
          id,
          left: 0,
          top: 0,
          width: 1280,
          height: 720,
          client_width: 1280,
          client_height: 720,
          border_left: 0,
          border_right: 0,
          border_top: 0,
          border_bottom: 0,
        }
      : null,
  }));
}
