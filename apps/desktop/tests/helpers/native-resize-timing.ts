/** @file 为原生计时校验与批量保存回归提供无身份信息的合法诊断。 */
import type { NativeResizeTiming } from '../../src/features/multi-launch/model/resize-timing';

/** 创建独立诊断样本，避免各用例修改相同数组。
 * @returns 字段完整且包含一次像素校正的模拟原生诊断。
 */
export function nativeResizeTiming(): NativeResizeTiming {
  return {
    operation_ms: 2000,
    settle_ms: 1950,
    position_ms: 20,
    read_ms: 4,
    set_pos_ms: 500,
    dwm_flush_ms: 5,
    retry_wait_ms: 400,
    confirm_wait_ms: 750,
    requests: 1,
    reads: 5,
    confirm_samples: 3,
    flush_failures: 0,
    initial_width: 1280,
    initial_height: 721,
    steps: [
      {
        requested_width: 1302,
        requested_height: 775,
        client_width: 1280,
        client_height: 720,
        set_pos_ms: 500,
        flush_ms: 5,
        observed_at_ms: 1000,
      },
    ],
  };
}
