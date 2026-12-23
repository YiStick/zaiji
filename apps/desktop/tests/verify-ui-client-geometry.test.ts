/** @file 验证 DOM 几何压扁、同级块碰撞重叠与双层输入框边框判定纯函数的单元测试。 */
import { describe, expect, it } from 'vitest';
import {
  computeRectIntersection,
  evaluateDoubleBorderInputs,
  evaluateSiblingOverlaps,
  evaluateSquashedControls,
  hasVisibleBoxBorder,
  isBorderSideVisible,
  type BorderBoxSnapshot,
  type RectBox,
} from '../tools/ui-client/geometry-rules.ts';

/** 构造四边一致的边框快照辅助函数。 */
function uniformBorder(width: number, style: string, color: string): BorderBoxSnapshot {
  const side = { width, style, color };
  return { top: side, right: side, bottom: side, left: side };
}

/** 构造像素边界矩形辅助函数。 */
function rectOf(left: number, top: number, width: number, height: number): RectBox {
  return { left, top, right: left + width, bottom: top + height, width, height };
}

describe('DOM 几何压扁与子元素越界判定', () => {
  it('拦住多行压扁按钮（scrollHeight > clientHeight + 3 或子元素越界 > 2px）', () => {
    const violations = evaluateSquashedControls('soul-analysis @ glass', [
      {
        selector: 'button.z-btn.sa-speed-card',
        text: '散件一速',
        clientHeight: 32,
        scrollHeight: 84,
        overflowY: 'visible',
        childOverflows: [{ selector: 'div.sa-speed-card-sub', topDelta: 0, bottomDelta: 26 }],
      },
      {
        selector: 'button.z-btn.sa-kpi-mini',
        text: '头（2速）',
        clientHeight: 32,
        scrollHeight: 34,
        overflowY: 'visible',
        childOverflows: [{ selector: 'strong.sa-kpi-mini-val', topDelta: 4.5, bottomDelta: 0 }],
      },
    ]);
    expect(violations).toHaveLength(2);
    expect(violations[0].kind).toBe('button-squashed');
    expect(violations[0].detail).toContain('84');
    expect(violations[1].detail).toContain('+4.5px');
  });

  it('放行刻意配置 overflow-y: auto/scroll 的滚动容器与正常高度按钮', () => {
    const violations = evaluateSquashedControls('workbench @ glass', [
      {
        selector: 'button.scroll-allowed',
        text: '可滚动',
        clientHeight: 32,
        scrollHeight: 88,
        overflowY: 'auto',
        childOverflows: [],
      },
      {
        selector: 'button.normal-btn',
        text: '确认',
        clientHeight: 36,
        scrollHeight: 38,
        overflowY: 'visible',
        childOverflows: [],
      },
    ]);
    expect(violations).toHaveLength(0);
  });
});

describe('同级块级元素/卡片几何碰撞重叠判定', () => {
  it('精确计算矩形交集并拦住 > 2px 的真实 2D 重叠', () => {
    expect(computeRectIntersection(rectOf(0, 0, 120, 60), rectOf(0, 50, 120, 40))).toEqual({
      overlapX: 120,
      overlapY: 10,
    });
    const violations = evaluateSiblingOverlaps('reading @ glass', [
      {
        containerSelector: 'article.profile-card',
        items: [
          {
            selector: 'dl.profile-resources',
            label: '斗技与资源',
            rect: rectOf(0, 120, 320, 110),
            visualRect: rectOf(0, 120, 320, 110),
          },
          {
            selector: 'footer.profile-card-footer',
            label: '最后更新',
            rect: rectOf(0, 218, 320, 64),
            visualRect: rectOf(0, 218, 320, 64),
          },
        ],
      },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0].kind).toBe('sibling-overlap');
    expect(violations[0].detail).toContain('320×12px');
  });

  it('放行紧邻无重叠或 <= 2px 容差内的同级卡片', () => {
    const violations = evaluateSiblingOverlaps('reading @ glass', [
      {
        containerSelector: 'div.card-grid',
        items: [
          {
            selector: 'article.card-1',
            label: '卡1',
            rect: rectOf(0, 0, 200, 100),
            visualRect: rectOf(0, 0, 200, 100),
          },
          {
            selector: 'article.card-2',
            label: '卡2',
            rect: rectOf(0, 99, 200, 100),
            visualRect: rectOf(0, 99, 200, 100),
          },
        ],
      },
    ]);
    expect(violations).toHaveLength(0);
  });
});

describe('输入框双层嵌套边框判定', () => {
  const solid = uniformBorder(1, 'solid', 'rgb(148, 163, 184)');
  const none = uniformBorder(0, 'none', 'transparent');
  const transparentSolid = uniformBorder(1, 'solid', 'rgba(0, 0, 0, 0)');

  it('准确识别可见盒边框，忽略透明边框与单边分隔线', () => {
    expect(isBorderSideVisible(solid.top)).toBe(true);
    expect(isBorderSideVisible(transparentSolid.top)).toBe(false);
    expect(hasVisibleBoxBorder(solid)).toBe(true);
    expect(hasVisibleBoxBorder(transparentSolid)).toBe(false);
    expect(hasVisibleBoxBorder({ ...none, bottom: solid.bottom })).toBe(false);
  });

  it('拦住输入壳体+内层边框以及外部紧贴冗余边框，放行单层标准输入框与宽裕卡片容器', () => {
    const violations = evaluateDoubleBorderInputs('lineup-configurations @ glass', [
      {
        shellSelector: 'div.z-input-shell',
        shellRect: rectOf(10, 10, 180, 32),
        shellBorder: solid,
        innerElements: [{ selector: 'input.z-input-el', border: solid }],
        outerWrapper: {
          selector: 'div.custom-input-wrap',
          rect: rectOf(6, 6, 188, 40),
          border: solid,
          extraInteractiveCount: 0,
        },
      },
      {
        shellSelector: 'div.z-input-shell.clean',
        shellRect: rectOf(10, 60, 180, 32),
        shellBorder: solid,
        innerElements: [{ selector: 'input.z-input-el', border: none }],
        outerWrapper: {
          selector: 'div.lc-skill-cell',
          rect: rectOf(4, 20, 192, 88),
          border: solid,
          extraInteractiveCount: 0,
        },
      },
    ]);
    expect(violations).toHaveLength(2);
    expect(violations.every((v) => v.kind === 'double-border-input')).toBe(true);
  });
});
