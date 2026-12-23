/** @file 验证工作台寄养记录快照校验器与 WorkbenchFoster 双标签联动渲染。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WorkbenchFoster } from '../../src/features/workbench/components/WorkbenchFoster';
import { fosterRecordsFromSnapshot } from '../../src/features/workbench/model/snapshot-data';
import type { AccountSnapshot } from '../../src/shared/types/account-types';

const NOW_MS = 1_796_700_000_000;

describe('工作台寄养记录快照校验与展示', () => {
  it('区分未读取、读取失败、格式损坏与完整寄养记录', () => {
    expect(fosterRecordsFromSnapshot(null)).toEqual({ value: null, error: '' });
    expect(
      fosterRecordsFromSnapshot({ errors: { foster_records: 'boom' } } as AccountSnapshot),
    ).toEqual({
      value: null,
      error: '寄养记录读取失败，请重新读取当前角色。',
    });
    expect(
      fosterRecordsFromSnapshot({
        foster_records: { my_records: [{ uid: '' }], friend_records: [] },
      } as unknown as AccountSnapshot).error,
    ).toContain('损坏条目');

    const valid = fosterRecordsFromSnapshot({
      foster_records: {
        my_records: [
          {
            uid: 'u1',
            name: '夏瑾凉安',
            level: 58,
            timestamp: 1_796_700_000 - 13 * 3600,
            card_item_id: 200036,
            card_name: '太鼓',
            card_star: 6,
            jade: 67,
          },
        ],
        friend_records: [
          {
            uid: 'u2',
            name: '新男神',
            level: 60,
            timestamp: 1_796_700_000 - 20 * 3600,
            card_item_id: 200026,
            card_name: '斗鱼',
            card_star: 6,
          },
        ],
      },
    });
    expect(valid.error).toBe('');
    expect(valid.value?.myRecords[0]).toMatchObject({
      name: '夏瑾凉安',
      cardName: '太鼓',
      cardStar: 6,
      jade: 67,
    });
    expect(valid.value?.friendRecords[0]).toMatchObject({
      name: '新男神',
      cardName: '斗鱼',
      cardStar: 6,
    });
  });

  it('WorkbenchFoster 同时展示寄养累计与我的/好友寄养记录并支持切换', () => {
    const parsed = fosterRecordsFromSnapshot({
      foster_records: {
        my_records: [
          {
            uid: 'u1',
            name: '夏瑾凉安',
            level: 58,
            timestamp: 1_796_700_000 - 13 * 3600,
            card_item_id: 200036,
            card_name: '太鼓',
            card_star: 6,
            jade: 67,
          },
        ],
        friend_records: [
          {
            uid: 'u2',
            name: '新男神',
            level: 60,
            timestamp: 1_796_700_000 - 20 * 3600,
            card_item_id: 200026,
            card_name: '斗鱼',
            card_star: 6,
          },
        ],
      },
    });

    render(
      <WorkbenchFoster
        income={{ jade: 8547, energy: 2628 }}
        records={parsed.value}
        recordsError={parsed.error}
        nowMs={NOW_MS}
        capturedAt="2026-12-08T00:48:00Z"
      />,
    );

    expect(screen.getByText('8,547')).toBeTruthy();
    expect(screen.getByText('2,628')).toBeTruthy();
    expect(screen.getByText('夏瑾凉安')).toBeTruthy();
    expect(screen.getByText('6★ 太鼓')).toBeTruthy();
    expect(document.querySelector('.realm-card-icon-img')?.getAttribute('src')).toBe(
      '/assets/realm-cards/200036.png',
    );
    expect(screen.getByText('+67 勾玉')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: '好友寄养记录 (1)' }));
    expect(screen.getByText('新男神')).toBeTruthy();
    expect(screen.getByText('6★ 斗鱼')).toBeTruthy();
    expect(document.querySelector('.realm-card-icon-img')?.getAttribute('src')).toBe(
      '/assets/realm-cards/200026.png',
    );
  });
});
