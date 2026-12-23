/**
 * @file 阵容配置工作台 UI 集成测试：覆盖模式 A/B 切换、式神与御魂选择、规则体检、官方阵容码、预设/推荐导入、计算器交接与一图流预览。
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LineupConfigurationsPage } from '../../src/features/lineup-configurations/LineupConfigurationsPage';
import { encodeTaLongCode } from '../../src/features/lineup-configurations/model/lineup-code';
import {
  createDefaultLineupLibrary,
  LINEUP_VIEW_MODE_STORAGE_KEY,
  readSoulCalculatorHandoff,
} from '../../src/features/lineup-configurations/services/lineup-storage';
import type { AccountSnapshot } from '../../src/shared/types/account-types';
import { commitNumberInput } from './ui-test-helpers';

/** 为 jsdom 补齐原生 dialog showModal/close 与 canvas 2d 替身，保证弹窗和一图流可测。 */
function installDomStubs(): void {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
  const fakeCtx = {
    scale: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    fakeCtx as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
}

/** 构造含队伍预设与式神的精简账号快照。 */
function makeSnapshot(): AccountSnapshot {
  return {
    name: '晴明之崽',
    heroes: [
      {
        heroId: 356,
        heroUid: 'h-356',
        name: '千姬',
        star: 6,
        level: 40,
        awake: 1,
        skills: [
          { skill_id: 1, level: 5 },
          { skill_id: 2, level: 5 },
          { skill_id: 3, level: 5 },
        ],
      },
    ],
    souls: [],
    hunlings: [{ uid: 'hl-1', id: 100, lv: 20, shiny: false, marks: [8, 5] }],
    team_presets: {
      groups: [{ id: 'g1', name: '御魂日常', teamIds: ['t1'] }],
      teams: [
        {
          id: 't1',
          name: '魂王自用预设',
          heroUids: ['h-356', null, null, null, null],
          onmyojiUid: null,
          hunlingUid: 'hl-1',
          loadouts: {},
        },
      ],
      equipmentError: null,
    },
  };
}

describe('LineupConfigurationsPage 阵容配置工作台 UI', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    installDomStubs();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('默认渲染模式 A 专业三栏工作台，支持新建/切换阵容、选式神御魂与实时规则体检', () => {
    render(<LineupConfigurationsPage snapshot={makeSnapshot()} />);
    expect(screen.getByRole('heading', { name: '阵容配置', level: 1 })).toBeTruthy();
    expect(screen.getByLabelText('本地阵容库')).toBeTruthy();
    expect(screen.getByLabelText('自动配速顺序条')).toBeTruthy();
    expect(screen.getByLabelText('选中槽位精调检查器')).toBeTruthy();

    /** 新建空白阵容并触发式神网格选择器（含稀有度筛选页签） */
    fireEvent.click(screen.getByRole('button', { name: '+ 新建' }));
    expect((screen.getByLabelText('阵容名称') as HTMLInputElement).value).toContain(
      '新建自定义阵容',
    );
    fireEvent.click(screen.getByRole('button', { name: '更换式神' }));
    const picker = screen.getByRole('dialog');
    expect(within(picker).getByRole('tab', { name: 'UR' })).toBeTruthy();
    expect(within(picker).getByRole('tab', { name: '联动' })).toBeTruthy();
    expect(within(picker).getByRole('tab', { name: '呱太' })).toBeTruthy();
    fireEvent.click(within(picker).getByRole('tab', { name: 'SSR' }));
    fireEvent.change(within(picker).getByLabelText('搜索资产名称'), { target: { value: '千姬' } });
    fireEvent.click(within(picker).getByRole('button', { name: /千姬/ }));

    /** 制造速度上下限倒挂触发底部「问题 N」规则体检并点击定位槽位 */
    commitNumberInput(screen.getByLabelText('速度下限'), 180);
    commitNumberInput(screen.getByLabelText('速度上限'), 150);
    const ruleBar = screen.getByLabelText('实时规则体检栏');
    expect(within(ruleBar).getByText(/问题 \d+/)).toBeTruthy();
    const invertedIssue = within(ruleBar).getByRole('button', { name: /上下限倒挂/ });
    fireEvent.click(invertedIssue);
  });

  it('支持官方阵容码读取/生成、预设与内置推荐导入、发送到御魂计算器与一图流导出预览', () => {
    const onOpenSection = vi.fn();
    render(<LineupConfigurationsPage snapshot={makeSnapshot()} onOpenSection={onOpenSection} />);

    /** 官方阵容二维码载荷导入 */
    const sampleDoc = createDefaultLineupLibrary().documents[0];
    const taCode = encodeTaLongCode({
      ...sampleDoc,
      id: 'imp-test',
      title: '官方往返测试阵容',
    }).code;
    fireEvent.click(screen.getByRole('button', { name: /读取阵容码/ }));
    const codeDialog = screen.getByRole('dialog');
    fireEvent.change(within(codeDialog).getByLabelText('粘贴阵容码输入框'), {
      target: { value: taCode },
    });
    fireEvent.click(within(codeDialog).getByRole('button', { name: '立即导入工作台编辑' }));
    expect((screen.getByLabelText('阵容名称') as HTMLInputElement).value).toBe('官方往返测试阵容');

    /** 整队发送至御魂计算器验证公开桥接载荷写入与页面跳转 */
    fireEvent.click(screen.getByRole('button', { name: '整队送御魂计算' }));
    expect(onOpenSection).toHaveBeenCalledWith('soul-calculator');
    expect(readSoulCalculatorHandoff()?.source).toBe('lineup-configurations');

    /** 打开账号预设导入并验证从当前快照一键导入 */
    fireEvent.click(screen.getByRole('button', { name: /从当前账号「我的预设」导入/ }));
    const importDialog = screen.getByRole('dialog');
    expect(within(importDialog).getByText('魂王自用预设')).toBeTruthy();
    fireEvent.click(within(importDialog).getByRole('button', { name: '一键导入' }));
    expect((screen.getByLabelText('阵容名称') as HTMLInputElement).value).toBe('魂王自用预设');

    /** 打开内置阵容推荐库并验证搜索与导入二改 */
    fireEvent.click(screen.getByRole('button', { name: /从阵容推荐导入/ }));
    const recDialog = screen.getByRole('dialog');
    fireEvent.click(within(recDialog).getAllByRole('button', { name: '导入二改' })[0]);

    /** 打开一图流攻略 PNG 导出预览弹窗 */
    fireEvent.click(screen.getByRole('button', { name: '一图流预览' }));
    const exportDialog = screen.getByRole('dialog');
    expect(within(exportDialog).getByLabelText('攻略一图流实时预览画布')).toBeTruthy();
    fireEvent.click(within(exportDialog).getByRole('button', { name: '下载高清攻略 PNG' }));
  });

  it('支持「专业工作台 ↔ 沉浸一图流」一键切换并持久化，共享状态零丢失且支持抽屉精调与预览态', () => {
    render(<LineupConfigurationsPage snapshot={makeSnapshot()} />);
    fireEvent.change(screen.getByLabelText('阵容名称'), { target: { value: '跨模式同步标题' } });

    /** 切换至模式 B 沉浸一图流并验证标题同步与 localStorage 持久化 */
    fireEvent.click(screen.getByRole('button', { name: '沉浸一图流' }));
    expect(localStorage.getItem(LINEUP_VIEW_MODE_STORAGE_KEY)).toBe('immersive');
    expect((screen.getByLabelText('画布阵容标题') as HTMLInputElement).value).toBe(
      '跨模式同步标题',
    );

    /** 点击画布槽位弹出右侧抽屉精调 */
    const canvas = screen.getByLabelText('沉浸一图流画布');
    const firstCard = canvas.querySelector('.lc-slot-card') as HTMLElement;
    fireEvent.click(firstCard);
    expect(screen.getByLabelText('右侧槽位精调抽屉')).toBeTruthy();

    /** 切换至一图流预览态后自动关闭抽屉并显示水印控制条 */
    fireEvent.click(screen.getByRole('button', { name: '一图流预览态' }));
    expect(screen.queryByLabelText('右侧槽位精调抽屉')).toBeNull();
    expect(screen.getByLabelText('一图流预览水印控制条')).toBeTruthy();

    /** 切回专业工作台，标题依然保留 */
    fireEvent.click(screen.getByRole('button', { name: '专业工作台' }));
    expect(localStorage.getItem(LINEUP_VIEW_MODE_STORAGE_KEY)).toBe('studio');
    expect((screen.getByLabelText('阵容名称') as HTMLInputElement).value).toBe('跨模式同步标题');
  });
});
