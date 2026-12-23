/** @file 通过真实 Vite 服务验证技能索引和外观资料在新增、修改、删除后都会更新。 */
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createServer } from 'vite';
import { expect, it, vi } from 'vitest';
import { appearanceCatalogPlugin } from '../tools/appearance-catalog-plugin';
import { heroSkillIndex } from '../tools/hero-skill-index-plugin';

/** cases 分别使用完整技能编号及完整外观字段，检查两种真实插件。 */
const cases = [
  {
    name: '技能',
    plugin: heroSkillIndex,
    folder: 'skill-details',
    prefix: 'skills-',
    url: 'virtual:hero-skill-index',
    /** @param id 本轮模拟的式神编号。@returns 有效技能资料。 */
    records: (id: string) => JSON.stringify([{ heroId: id }]),
  },
  {
    name: '外观',
    plugin: appearanceCatalogPlugin,
    folder: 'cosmetics',
    prefix: '',
    url: 'virtual:appearance-catalog',
    /** @param id 本轮模拟的外观编号。@returns 完整外观资料。 */
    records: (id: string) =>
      JSON.stringify([
        {
          id,
          kind: 'skin',
          name: '测试',
          ownerName: null,
          category: null,
          tags: [],
          imageSource: null,
          collectible: false,
        },
      ]),
  },
];

it.each(cases)(
  '$name 资料的三类变化都会重建虚拟模块',
  async ({ plugin, folder, prefix, url, records }) => {
    /** root 是本测试独占的临时项目，directory 是与真实项目同结构的资料目录。 */
    const root = mkdtempSync(join(tmpdir(), 'zaiji-skill-hmr-'));
    const directory = join(root, 'src/shared/catalog/data', folder);
    mkdirSync(directory, { recursive: true });
    /** first/second 是受控分片；url 通过插件解析为本地虚拟索引模块。 */
    const first = join(directory, `${prefix}001.json`);
    const second = join(directory, `${prefix}002.json`);
    writeFileSync(first, records('1'));
    /** server 只监听本机随机端口，结束时关闭，不访问实际客户端资料。 */
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [plugin()],
      server: { host: '127.0.0.1', port: 0 },
    });
    try {
      await server.listen();
      /** reload 记录本轮环境的重载通知，核对文件事件确实进入插件而非手工重建。 */
      const reload = vi.spyOn(server.environments.client.hot, 'send');
      expect((await server.transformRequest(url))?.code).toContain('"1"');
      await vi.waitFor(() =>
        expect(
          Object.values(server.watcher.getWatched()).some((files) =>
            files.includes(basename(first)),
          ),
        ).toBe(true),
      );
      writeFileSync(first, records('2'));
      await vi.waitFor(() => expect(reload).toHaveBeenCalledWith({ type: 'full-reload' }));
      expect((await server.transformRequest(url))?.code).toContain('"2"');
      expect((await server.transformRequest(url))?.code).not.toContain('"1"');
      reload.mockClear();
      writeFileSync(second, records('3'));
      await vi.waitFor(() => expect(reload).toHaveBeenCalledWith({ type: 'full-reload' }));
      expect((await server.transformRequest(url))?.code).toContain('"3"');
      reload.mockClear();
      unlinkSync(first);
      await vi.waitFor(() => expect(reload).toHaveBeenCalledWith({ type: 'full-reload' }));
      expect((await server.transformRequest(url))?.code).not.toContain('"2"');
      expect((await server.transformRequest(url))?.code).toContain('"3"');
    } finally {
      await server.close();
      // 清理前核实绝对路径属于系统临时目录且为本测试生成的专用目录。
      assert.equal(dirname(resolve(root)), resolve(tmpdir()));
      assert.ok(basename(root).startsWith('zaiji-skill-hmr-'));
      rmSync(root, { recursive: true, force: true });
    }
  },
  15000,
);
