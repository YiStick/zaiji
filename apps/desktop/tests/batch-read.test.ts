/**
 * @file 验证一次授权批量读取的事件汇总、失败隔离和监听清理。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { BatchEvent, BatchProgress } from '../src/features/account-read/model/read-batch.ts';
import { readBatch } from '../src/features/account-read/model/read-batch.ts';

/**
 * 实时事件与最终结果可能重复，应只计算一次并保留全部账号。
 */
test('批量读取汇总事件并去重', async () => {
  /**
   * events 收集进度；handler 是模拟监听回调；cleaned 表示监听是否移除。
   */
  const events: BatchProgress<{ pid: number }>[] = [];
  let handler: (event: BatchEvent<{ pid: number }>) => void = () => {};
  let cleaned = false;
  /**
   * result 是模拟的两个成功账号和一个失败账号。
   */
  const result = [
    { pid: 11, state: 'success', data: { pid: 11 } },
    { pid: 22, state: 'failed', error: '读取失败' },
    { pid: 33, state: 'success', data: { pid: 33 } },
  ];
  const summary = await readBatch(
    [11, 22, 33],
    async () => {
      handler({ pid: 11, state: 'reading' });
      handler(result[0]);
      handler(result[1]);
      return result;
    },
    async (callback) => {
      handler = callback;
      return () => {
        cleaned = true;
      };
    },
    (update) => events.push(update),
  );
  assert.deepEqual(summary, { total: 3, completed: 3, failed: 1, firstSuccess: 11 });
  assert.equal(events.filter((event) => event.pid === 11).length, 1);
  assert.equal(events.find((event) => event.pid === 22)?.error, '读取失败');
  assert.equal(events.at(-1)?.result?.pid, 33);
  assert.equal(cleaned, true);
});

/**
 * 授权取消时必须移除监听，并向调用方返回错误。
 */
test('授权失败仍清理事件监听', async () => {
  let cleaned = false;
  await assert.rejects(
    readBatch(
      [1],
      async () => {
        throw new Error('授权取消');
      },
      async () => () => {
        cleaned = true;
      },
      () => {},
    ),
    /授权取消/,
  );
  assert.equal(cleaned, true);
});

/**
 * 没有选中客户端时不得启动读取器或注册监听。
 */
test('空任务不触发读取', async () => {
  let calls = 0;
  const summary = await readBatch(
    [],
    async () => {
      calls += 1;
      return [];
    },
    async () => {
      calls += 1;
      return () => {};
    },
    () => {},
  );
  assert.equal(calls, 0);
  assert.equal(summary.firstSuccess, null);
});
