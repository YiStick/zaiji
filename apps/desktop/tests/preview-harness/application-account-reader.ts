/** @file 网页联调的模拟客户端，只使用应用预置的匿名档案。 */
import { readBatch } from '../../src/features/account-read/model/read-batch';
import type { BatchEvent } from '../../src/features/account-read/model/read-batch';
import type { AccountReader } from '../../src/features/account-read/services/account-reader';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { applicationSamples } from './application-samples';

/** 使用独立的预览编号关联两个匿名客户端和各自档案。 */
const samplesByPid = new Map(applicationSamples.map((snapshot, index) => [index + 1, snapshot]));
/** 给浏览器留出一帧以上展示不定进度和逐个完成状态。 */
const PREVIEW_DELAY_MS = 250;

/** 等待一小段时间显示本轮模拟状态。@returns 延时结束的任务。 */
function pausePreview(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, PREVIEW_DELAY_MS));
}

/** 复用正式读取进度协议，不注册原生事件或访问本机游戏。 */
export const applicationAccountReader: AccountReader = {
  mode: 'preview',
  async detect() {
    await pausePreview();
    return [...samplesByPid.keys()].map((pid) =>
      pid === 1 ? { pid, window_title: '朝月-相伴长情' } : { pid },
    );
  },
  read(pids, onUpdate) {
    /** publish 是本轮联调的本地回调，readBatch 会在结束时解除它。 */
    let publish: ((event: BatchEvent<AccountSnapshot>) => void) | undefined;
    return readBatch<AccountSnapshot>(
      pids,
      async () => {
        /** results 使用共享批次逻辑的最终结果格式，同时逐个演示实际读取进度。 */
        const results: BatchEvent<AccountSnapshot>[] = [];
        for (const pid of pids) {
          publish?.({ pid, state: 'reading' });
          await pausePreview();
          /** snapshot 来自当前模拟客户端的匿名资料。 */
          const snapshot = samplesByPid.get(pid);
          const result: BatchEvent<AccountSnapshot> = snapshot
            ? {
                pid,
                state: 'success',
                data: { ...snapshot, captured_at: new Date().toISOString() },
              }
            : { pid, state: 'failed', error: '这个模拟客户端已失效，请重新检测。' };
          results.push(result);
          publish?.(result);
        }
        return results;
      },
      async (listener) => {
        publish = listener;
        return () => {
          publish = undefined;
        };
      },
      onUpdate,
    );
  },
};
