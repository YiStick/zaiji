/** @file 覆盖 MultiChoiceMenu、ChoiceMenu、ContextMenu、VersionActivityTooltip 与 official-notice-parser 全分支。 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  latestOfficialNotice,
  parseOfficialNotice,
} from '../../src/features/workbench/model/official-notice-parser';
import { VersionActivityTooltip } from '../../src/features/workbench/components/VersionActivityTooltip';
import type { VersionActivity } from '../../src/features/workbench/model/types';
import { ChoiceMenu, ContextMenu } from '@zaiji/ui';
import { getChoiceTrigger } from './ui-test-helpers';

afterEach(() => {
  vi.restoreAllMocks();
});

/** 构造贴近窗口底部的矩形用于触发弹层向上翻转分支。 */
const BOTTOM_RECT = {
  top: 660,
  bottom: 690,
  left: 50,
  right: 150,
  width: 100,
  height: 30,
  x: 50,
  y: 660,
  toJSON: () => ({}),
};

describe('共享菜单、悬浮提示与官网公告解析全分支覆盖', () => {
  it('ChoiceMenu 多选与单选覆盖向上翻转、方向键/Home/End/Enter/Space 与外部点击关闭', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(BOTTOM_RECT);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 720 });

    const onMulti = vi.fn();
    const { rerender } = render(
      <ChoiceMenu
        multiple
        ariaLabel="多选菜单"
        placeholder="请选择"
        emptyText="无选项"
        options={[
          { value: 'a', label: '选项A' },
          { value: 'b', label: '选项B' },
        ]}
        values={['a']}
        onValuesChange={onMulti}
      />,
    );
    const multiBtn = getChoiceTrigger('多选菜单');
    fireEvent.click(multiBtn);
    fireEvent.keyDown(multiBtn, { key: 'ArrowDown' });
    fireEvent.keyDown(multiBtn, { key: 'Enter' });
    expect(onMulti).toHaveBeenCalledWith(['a', 'b']);
    fireEvent.keyDown(multiBtn, { key: 'ArrowUp' });
    fireEvent.keyDown(multiBtn, { key: ' ' });
    expect(onMulti).toHaveBeenCalledWith([]);
    fireEvent.mouseDown(document.body);
    fireEvent.click(multiBtn);
    fireEvent.click(multiBtn);
    rerender(
      <ChoiceMenu
        multiple
        ariaLabel="多选菜单"
        placeholder="请选择"
        emptyText="无选项"
        options={[{ value: 'a', label: '选项A' }]}
        values={[]}
        onValuesChange={onMulti}
      />,
    );
    expect(screen.getByText('请选择')).toBeTruthy();

    const onSingle = vi.fn();
    render(
      <ChoiceMenu
        ariaLabel="单选菜单"
        value="a"
        options={[
          { value: 'a', label: '甲' },
          { value: 'b', label: '乙' },
        ]}
        onChange={onSingle}
      />,
    );
    const singleBtn = getChoiceTrigger('单选菜单');
    for (const key of ['End', 'Home', 'ArrowDown', 'Enter']) {
      if (key === 'End') fireEvent.click(singleBtn);
      fireEvent.keyDown(singleBtn, { key });
    }
    expect(onSingle).toHaveBeenCalledWith('b');
    fireEvent.click(singleBtn);
    fireEvent.click(singleBtn);
  });

  it('ContextMenu 覆盖上下键导航、忽略无关按键与外部点击关闭', () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    render(
      <ContextMenu
        open
        anchorPoint={{ x: 40, y: 40 }}
        ariaLabel="右键菜单"
        onClose={onClose}
        items={[
          { id: 'act1', label: '主操作', onSelect },
          { id: 'act2', label: '次操作', onSelect: vi.fn() },
        ]}
      />,
    );
    const menu = screen.getByRole('menu', { name: '右键菜单' });
    for (const key of ['a', 'ArrowDown', 'ArrowUp']) {
      fireEvent.keyDown(menu, { key });
    }
    fireEvent.click(screen.getByRole('menuitem', { name: '主操作' }));
    expect(onSelect).toHaveBeenCalledOnce();
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalled();
  });

  it('VersionActivityTooltip 覆盖向上展开、内部滚动不关、外部滚动/Esc/移出关闭与移回锚点保留', () => {
    const onDismiss = vi.fn();
    const activity: VersionActivity = {
      id: 'act-1',
      title: '测试活动',
      category: 'event',
      start: '2026-05-01',
      startTime: '08:00',
      end: '2026-05-07',
      endTime: '23:59',
      source: 'builtin',
    } as unknown as VersionActivity;

    const { rerender } = render(<button type="button">活动锚点</button>);
    const anchorBtn = screen.getByRole('button', { name: '活动锚点' }) as HTMLButtonElement;
    vi.spyOn(anchorBtn, 'getBoundingClientRect').mockReturnValue(BOTTOM_RECT);
    rerender(
      <>
        <button type="button">活动锚点</button>
        <VersionActivityTooltip
          id="tip-1"
          activity={activity}
          anchor={{ element: anchorBtn, activityId: 'act-1', x: 60 }}
          notices={[]}
          onDismiss={onDismiss}
        />
      </>,
    );
    const tip = screen.getByRole('tooltip');
    fireEvent.scroll(tip);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.mouseLeave(tip, { relatedTarget: anchorBtn });
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.mouseLeave(tip, { relatedTarget: document.body });
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.scroll(window);
    expect(onDismiss).toHaveBeenCalledTimes(3);
  });

  it('official-notice-parser 覆盖缺 title 回退、非法日期、跨年加减一年与空内容拒收', () => {
    const listHtml = `<div id="Jlist">
      <a class="link" href="https://yys.163.com/news/update/20260102/23024_1.html"><span class="p-tit">《阴阳师》手游12月31日维护更新公告</span></a>
      <a class="link" href=""></a>
    </div>`;
    const latest = latestOfficialNotice(listHtml);
    expect(latest?.title).toContain('12月31日维护更新公告');

    const janEntry = {
      title: '《阴阳师》手游12月31日维护更新公告',
      url: 'https://yys.163.com/news/update/20260102/23024_1.html',
      published: '2026-01-02',
    };
    const decParsed = parseOfficialNotice(
      `<h1>${janEntry.title}</h1><div class="artDate">${janEntry.published}</div><div class="artText"><p>1. 新年活动<br/>活动时间：1月5日<br/>可获得神秘的符咒</p><p>2. 无效日<br/>活动时间：2月30日<br/>可获得勾玉</p><p>3. 活动开启<br/>活动时间：1月6日<br/>可获得勾玉</p></div>`,
      janEntry,
    );
    expect(decParsed?.maintenance).toBe('2025-12-31');

    const decEntry = {
      title: '《阴阳师》手游维护更新公告',
      url: 'https://yys.163.com/news/update/20251230/23024_2.html',
      published: '2025-12-30',
    };
    const nextYear = parseOfficialNotice(
      `<h1>${decEntry.title}</h1><div class="artDate">${decEntry.published}</div><div class="artText"><p>维护时间：1月2日</p></div>`,
      decEntry,
    );
    expect(nextYear?.maintenance).toBe('2026-01-02');
    expect(
      parseOfficialNotice(
        `<h1>${decEntry.title}</h1><div class="artDate">${decEntry.published}</div><div class="artText"><p>无日期说明</p></div>`,
        decEntry,
      ),
    ).toBeNull();
  });
});
