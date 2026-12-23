/** @file 验证主题配置能够安全恢复，旧值或无效值使用默认主题。 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { resolveTheme, themes } from '../src/features/settings/theme-options.ts';

test('已支持主题可恢复，未知或缺失配置回退到笼梦主题', () => {
  for (const theme of themes) assert.equal(resolveTheme(theme.id), theme.id);
  assert.equal(resolveTheme(null), 'dream');
  assert.equal(resolveTheme('unknown'), 'dream');
});
