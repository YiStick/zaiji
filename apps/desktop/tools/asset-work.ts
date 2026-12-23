/** @file 限制图片编码并发，等待全部已派发任务结束后统一报告失败。 */

/**
 * 有界并发处理静态资源。
 * @param items 已排序的输入。
 * @param work 单项异步工作。
 * @param concurrency 同时执行数量，默认为四。
 * @returns 按输入顺序排列的结果；任一失败则抛出其实际错误。
 */
export async function mapAssetWork<Input, Output>(
  items: Input[],
  work: (item: Input) => Promise<Output>,
  concurrency = 4,
): Promise<Output[]> {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('资源并发数必须是正整数');
  /** results 按编号存结果；next 只在同步取任务时推进，不会派发同一项两次。 */
  const results = new Array<Output>(items.length);
  let next = 0;
  /** workers 为有界任务循环，避免一次启动全部图片编码耗尽内存。 */
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      /** index、item 是当前项及输入，等待编码前已经领取完毕。 */
      const index = next++;
      const item = items[index];
      results[index] = await work(item);
    }
  });
  /** settled、failure 确保失败后也等待其他正在运行的工作，避免输出半份成功报告。 */
  const settled = await Promise.allSettled(workers);
  const failure = settled.find((item) => item.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
  return results;
}
