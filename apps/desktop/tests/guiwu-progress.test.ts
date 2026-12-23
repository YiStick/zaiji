/** @file 验证鬼武达摩进度展示不会混淆其他式神、零天和未读取。 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { formatGuiwuProgress } from '../src/features/characters/guiwu-progress.ts';

test('鬼武达摩展示已读取的本轮签到天数', () => {
  assert.equal(formatGuiwuProgress(499, 1, 132), '132/365 天');
  assert.equal(formatGuiwuProgress('499', 1, 0), '0/365 天');
  assert.equal(formatGuiwuProgress(499, 1, 364), '364/365 天');
  assert.equal(formatGuiwuProgress(499, 1, null), '未读取');
  assert.equal(formatGuiwuProgress(499, 1, 365), '未读取');
  assert.equal(formatGuiwuProgress(499, 0, 132), '—');
  assert.equal(formatGuiwuProgress(555, 1, 132), '—');
});
