/** @file PR-05 UI 双极回归测试：验证规则保存失败保留用户草稿、导出弹窗 v2 文案与全达标缓存冷启动恢复诚实提示。 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountReadState } from '../../src/features/account-read/overview';
import { FullLevelReview } from '../../src/features/soul-discard/components/FullLevelReview';
import { clearDiscardResultCache } from '../../src/features/soul-discard/services/discard-result-cache';
import { SoulDiscardPage } from '../../src/features/soul-discard/SoulDiscardPage';
import type { AccountSnapshot, SoulRecord } from '../../src/shared/types/account-types';
import { simulateColdRestart } from '../helpers/simulate-cold-restart';

/** 构造 100% 触发真 17 极速保护的六星 +15 御魂（确保分析后 0 弃置候选但 totalAnalyzed = 1）。 */
function makeGraduatedSpeedSoul(): SoulRecord {
  return {
    uid: 'speed-18',
    suitId: 300010,
    equipId: 110006,
    strongLevel: 15,
    inPlan: false,
    baseAttrs: { attackAdditionVal: 486 },
    randomAttrs: {
      speedAdditionVal: 18,
      critRateAdditionVal: 0.03,
      attackAdditionRate: 0.03,
      maxHpAdditionRate: 0.03,
    },
    randomAttrRolls: [
      ['speedAdditionVal', 3],
      ['critRateAdditionVal', 0.03],
      ['attackAdditionRate', 0.03],
      ['maxHpAdditionRate', 0.03],
      ['speedAdditionVal', 3],
      ['speedAdditionVal', 3],
      ['speedAdditionVal', 3],
      ['speedAdditionVal', 3],
      ['speedAdditionVal', 3],
    ],
  };
}

describe('PR-05 御魂规则保存失败草稿保护、导出 v2 文案与全达标缓存冷启动恢复', () => {
  beforeEach(() => {
    localStorage.clear();
    clearDiscardResultCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('M-21 & L-12: 写盘抛错时不清空用户已编辑的方案名称与阈值草稿，且导出弹框展示 v2 文案', async () => {
    const snap: AccountSnapshot = {
      name: '草稿测试号',
      server_id: 10001,
      short_id: '501',
      captured_at: '2026-12-28T04:00:00Z',
      souls: [makeGraduatedSpeedSoul()],
    };
    const account = {
      data: snap,
      snapshots: {},
      activePid: 1,
      selectAccount: vi.fn(),
    } as unknown as AccountReadState;

    render(<SoulDiscardPage account={account} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '御魂规则' }));

    // 先新建自定义档位以便编辑方案名称
    fireEvent.click(screen.getByRole('button', { name: '+ 复制当前档位新建' }));
    const nameInput = (await screen.findByLabelText('方案名称')) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: '我的精调斗技草稿' } });
    expect(nameInput.value).toBe('我的精调斗技草稿');

    // 模拟底层存储写入失败（如磁盘占用或配额错误），点击保存后用户草稿必须原样保留
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('模拟磁盘占句柄写入失败');
    });
    fireEvent.click(screen.getByRole('button', { name: '保存并应用' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('保存御魂规则方案失败');
    });
    expect((screen.getByLabelText('方案名称') as HTMLInputElement).value).toBe('我的精调斗技草稿');

    // 解除写入故障后直接再次点击保存即可成功落盘
    setItemSpy.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: '保存并应用' }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('御魂规则方案已保存并应用');
    });

    // 打开导出弹框核验 v2 格式说明文案
    fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));
    expect(screen.getByText(/zaiji-soul-rule-preset v2/)).toBeTruthy();
  });

  it('M-24: 全部 +15 御魂达标（0 候选）经跨会话冷启动恢复缓存后，绝不误报「当前角色没有 +15 满级御魂」', async () => {
    const snap: AccountSnapshot = {
      name: '全毕业角色',
      server_id: 10001,
      short_id: '502',
      captured_at: '2026-12-28T04:10:00Z',
      souls: [makeGraduatedSpeedSoul()],
    };
    const { unmount } = render(<FullLevelReview snapshot={snap} goToReading={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '确认规则并分析' }));
    expect(screen.getByText(/当前筛选条件下没有建议弃置的满级御魂/)).toBeTruthy();
    unmount();

    // 模拟冷启动：清空内存 LRU 仅保留 localStorage 压缩后的 rows: [] + summary.totalAnalyzed: 1
    await simulateColdRestart({
      resetMemoryStores: [() => clearDiscardResultCache()],
    });
    // 注意 clearDiscardResultCache() 无参会顺带删 localStorage，simulateColdRestart finally 会按重启前快照完整还原 localStorage

    render(<FullLevelReview snapshot={snap} goToReading={vi.fn()} />);
    expect(screen.getByText(/已恢复上次整理结果/)).toBeTruthy();
    expect(screen.getByText(/当前筛选条件下没有建议弃置的满级御魂/)).toBeTruthy();
    expect(screen.queryByText('当前角色没有 +15 满级御魂。')).toBeNull();
  });
});
