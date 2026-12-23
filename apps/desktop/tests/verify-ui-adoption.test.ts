/**
 * @file 验证 UI 组件库 100% 收拢硬门禁的三类规则（正例零误报、反例零漏报与 --scope 分区自检）。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { auditCssSource } from '../tools/ui-adoption/css-rules.ts';
import { auditEntryImportOrder, auditTsxSource } from '../tools/ui-adoption/tsx-rules.ts';
import { verifyUiAdoption } from '../tools/verify-ui-adoption.ts';

/** 收集测试临时目录并在每个用例后自动清理。 */
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('verify-ui-adoption 规则 1：TSX 零裸原语与零手写 createPortal', () => {
  it('拦截全部 7 类裸原生标签及直接/别名/成员调用 createPortal', () => {
    const badTsx = `
import ReactDOM, { createPortal as mountPortal } from 'react-dom';
export function Demo() {
  return (
    <div>
      <button type="button">点我</button>
      <input type="text" />
      <select><option>A</option></select>
      <textarea />
      <dialog open />
      <table><tbody /></table>
      <progress value={1} max={2} />
      {mountPortal(<span />, document.body)}
      {ReactDOM.createPortal(<span />, document.body)}
    </div>
  );
}
`;
    const issues = auditTsxSource('src/features/demo/Demo.tsx', badTsx);
    const bare = issues.filter((item) => item.rule === 'no-bare-primitive');
    const portals = issues.filter((item) => item.rule === 'no-raw-portal');
    expect(bare).toHaveLength(7);
    expect(portals).toHaveLength(3);
  });

  it('放行组件库组件、SVG、注释与字符串字面量，实现零误报', () => {
    const cleanTsx = `
import { Button, Input, Select, Textarea, Dialog, Table, ProgressBar } from '@zaiji/ui';
/** 注释中的 <button> <input> createPortal( 不得触发误报。 */
const hint = '<button><input><select>createPortal(x, y)';
export function Clean(el: HTMLButtonElement | null) {
  return (
    <section data-hint={hint} data-ready={Boolean(el)}>
      <Button>提交</Button>
      <Input value="" onChange={() => {}} />
      <Select options={[]} />
      <Textarea value="" />
      <Dialog open={false} onClose={() => {}} />
      <Table />
      <ProgressBar value={50} />
      <svg><rect width={4} height={4} /></svg>
    </section>
  );
}
`;
    expect(auditTsxSource('src/features/demo/Clean.tsx', cleanTsx)).toEqual([]);
  });
});

describe('verify-ui-adoption 规则 2：入口首行导入顺序与 CSS @layer 全覆盖', () => {
  it('拦截窗口入口把业务组件排在样式入口之前或 pet.tsx 先载入本地样式', () => {
    const badMain = `
import { App } from './app/App';
import './shared/styles/index.css';
export const x = App;
`;
    expect(auditEntryImportOrder('src/main.tsx', badMain)).toHaveLength(1);

    const badPet = `
import './features/desktop-pet/styles/pet-window.css';
import '@zaiji/ui/styles/tokens-foundation.css';
import { DesktopPet } from './features/desktop-pet/DesktopPet';
export const y = DesktopPet;
`;
    expect(auditEntryImportOrder('src/pet.tsx', badPet)).toHaveLength(1);

    const goodPet = `
import '@zaiji/ui/styles/tokens-foundation.css';
import '@zaiji/ui/styles/skins.css';
import './features/desktop-pet/styles/pet-window.css';
import { DesktopPet } from './features/desktop-pet/DesktopPet';
export const z = DesktopPet;
`;
    expect(auditEntryImportOrder('src/pet.tsx', goodPet)).toEqual([]);
  });

  it('拦截未分层顶层样式、@import layer() 嵌套与非法层名，放行规范 @layer 与 @keyframes', () => {
    const badCss = `
@import './a.css' layer(base);
@layer reset, tokens, features;
.card { color: var(--z-text-1); }
@layer primitives { .override { color: var(--z-text-1); } }
`;
    const issues = auditCssSource('src/features/demo/demo.css', badCss);
    expect(issues.filter((item) => item.rule === 'css-layer')).toHaveLength(4);

    const goodCss = `
@keyframes demoFade { from { opacity: 0; } to { opacity: 1; } }
@layer features {
  .demo-card { background: var(--z-bg-surface); content: "{ not a block }"; }
  @media (max-width: 720px) { .demo-card { padding: var(--z-space-2); } }
}
`;
    expect(auditCssSource('src/features/demo/demo.css', goodCss)).toEqual([]);
  });
});

describe('verify-ui-adoption 规则 3：语义状态令牌护栏、CSS 单向边界与 --scope 分区', () => {
  it('拦截普通容器/控件误用状态令牌与越界 @import，放行真实错误与告警选择器', () => {
    const badCss = `
@import '@zaiji/asset-extractor/styles.css';
@import '@zaiji/ui/src/styles/index.css';
@layer features {
  .primary { background: var(--z-danger-fg); }
  .data-table th { background: var(--z-warning-bg); }
  .preview::backdrop { background: color-mix(in srgb, var(--z-info-fg) 60%, transparent); }
  .demo-root { --card-bg: var(--z-warning-bg); }
}
`;
    const issues = auditCssSource('src/features/demo/bad.css', badCss);
    expect(issues.filter((item) => item.rule === 'css-boundary')).toHaveLength(2);
    expect(issues.filter((item) => item.rule === 'css-status-token')).toHaveLength(4);

    const goodCss = `
@layer features {
  .demo-root { --demo-warn-fg: var(--z-warning-fg); }
  .demo-error, .demo-field[aria-invalid='true'] { color: var(--z-danger-fg); }
  .demo-delete-btn:hover { background: var(--z-danger-bg); }
  .demo-conflict-badge { border-color: var(--z-danger-bd); }
}
`;
    expect(auditCssSource('src/features/demo/good.css', goodCss)).toEqual([]);
  });

  it('支持 --scope 仅扫描目标子目录并拒绝逃逸出 src/', () => {
    const root = mkdtempSync(join(tmpdir(), 'zaiji-adoption-'));
    tempDirs.push(root);
    mkdirSync(join(root, 'src/features/clean'), { recursive: true });
    mkdirSync(join(root, 'src/features/dirty'), { recursive: true });
    writeFileSync(
      join(root, 'src/features/clean/Clean.tsx'),
      "import { Button } from '@zaiji/ui';\nexport function Clean() { return <Button>OK</Button>; }\n",
    );
    writeFileSync(
      join(root, 'src/features/clean/clean.css'),
      '@layer features {\n  .clean { color: var(--z-text-1); }\n}\n',
    );
    writeFileSync(
      join(root, 'src/features/dirty/Dirty.tsx'),
      'export function Dirty() { return <button type="button">Bad</button>; }\n',
    );

    const cleanRes = verifyUiAdoption({ rootDir: root, scope: 'src/features/clean' });
    expect(cleanRes.violations).toEqual([]);
    expect(cleanRes.tsxFiles).toBe(1);
    expect(cleanRes.cssFiles).toBe(1);

    const dirtyRes = verifyUiAdoption({ rootDir: root, scope: 'src/features/dirty' });
    expect(dirtyRes.violations).toHaveLength(1);
    expect(dirtyRes.summaryByRule['no-bare-primitive']).toBe(1);

    expect(() => verifyUiAdoption({ rootDir: root, scope: '../outside' })).toThrow();
  });
});
