/** @file 用隔离文件系统执行旧维护入口，验证多行分组不会丢失，缺少编号时不会部分覆盖文档。 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

/** 实际维护入口；Vitest 的工作目录固定为客户端，虚拟环境只替换输入输出。 */
const script = readFileSync(path.resolve('../../probes/resource-probe/create-doc.cjs'), 'utf8');

/** 运行原脚本。@param mode 正常、未知编号或游戏动态编号输入。@returns 已写文档及可执行入口。 */
function fixture(mode: 'normal' | 'missing' | 'timed' = 'normal') {
  /** written 捕获写入，groups 保持多组结构；当前导出不受源文件换行格式影响。 */
  const written = new Map<string, string>();
  /** second 根据真实业务类别选择，未声明的名称仍须在写入前拒绝。 */
  const second = { normal: '体力', missing: '未知', timed: '神秘的符咒·限时' }[mode];
  const groups = [
    { title: '货币', names: ['金币'] },
    { title: '挑战', names: [second, '券'] },
  ];
  /** filesystem 只允许已有两类静态目录输入，其他读取立即失败。 */
  const filesystem = {
    mkdirSync: () => undefined,
    readdirSync: () => ['heroes.json'],
    readFileSync: (file: string) =>
      JSON.stringify(
        file.endsWith('soul-catalog.json')
          ? { 1: '套装' }
          : { 100: { name: '式神', rarity: 'SSR' } },
      ),
    writeFileSync: (file: string, content: string) => written.set(path.basename(file), content),
  };
  /** execute 使用带中文空格的移动位置，仅暴露必要模块，禁止访问真实本机文件。 */
  const execute = () =>
    runInNewContext(script, {
      __dirname: path.resolve('中文 空格/probes/resource-probe'),
      console: { log: () => undefined },
      require: (name: string) => {
        if (name === 'node:fs') return filesystem;
        if (name === 'node:path') return path;
        if (name.endsWith('resource-names.ts'))
          return { resourceNamesById: { 1: '金币', 2: '体力', 3: '券' } };
        if (name.endsWith('resource-groups.ts')) return { resourceGroups: groups };
        throw new Error('未声明的维护依赖');
      },
    });
  return { written, execute };
}

it('全部资源分组均进入编号文档，不依赖 TypeScript 源码是否采用多行格式', () => {
  const { written, execute } = fixture();
  execute();
  const result = written.get('资产盘点资源编号.md');
  expect(result).toContain('## 货币');
  expect(result).toContain('## 挑战');
  expect(result).toContain('| 1 | 金币 |');
  expect(result).toContain('| 2 | 体力 |');
  expect(result).toContain('| 3 | 券 |');
});

it('任一分组缺少编号时在写入所有文档之前失败', () => {
  const { written, execute } = fixture('missing');
  expect(execute).toThrow('缺少编号');
  expect(written.size).toBe(0);
});

it('限时资源使用真实读取编号说明，不把普通符咒编号当作已验证结果', () => {
  const { written, execute } = fixture('timed');
  execute();
  expect(written.get('资产盘点资源编号.md')).toContain(
    '| 以游戏读取条目的 id 为准 | 神秘的符咒·限时 |',
  );
});
