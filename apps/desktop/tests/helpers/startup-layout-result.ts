/** @file 生成启动收尾的受控原生结果，几何只由测试输入决定，不访问桌面。 */
import { instanceReadinessFixture } from './instance-readiness';

/** 返回全局复核通过的夹具结果。
 * @param ids 本轮可见窗口标识。
 * @param unchanged 已在目标位置而跳过的数量，默认全部。
 * @param monitorId 夹具最终显示器标识。
 * @returns 包含真实协议字段的独立测试对象。
 */
export function startupLayoutResult(
  ids: string[],
  unchanged = ids.length,
  monitorId = 'screen-main',
) {
  return {
    engine: {
      count: ids.length,
      geometries: instanceReadinessFixture(ids, new Set(ids)).flatMap((item) =>
        item.geometry
          ? [{ ...item.geometry, height: item.geometry.client_height + 32, monitor_id: monitorId }]
          : [],
      ),
      timing: {
        measure_ms: 1,
        plan_ms: 0.1,
        move_ms: 0.2,
        verify_ms: 1,
        moved: ids.length - unchanged,
        unchanged,
      },
    },
    worker_queue_ms: 0.1,
    resolve_ms: 1,
    operation_ms: 2.5,
    total_ms: 4,
  };
}
