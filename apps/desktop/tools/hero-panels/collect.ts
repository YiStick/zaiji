/** @file 逐点采集官网公开属性并保存响应哈希，支持断点继续；不推算缺失值。 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** 输出到显式目录，不覆盖项目内已验收资料。 */
const destination = process.argv[2];
if (!destination) throw new Error('请传入独立采集目录，再使用 generate.ts 校验导入。');
const root = resolve(destination);
mkdirSync(root, { recursive: true });
const host = 'https://g37simulator.webapp.163.com';
const response = await fetch(host + '/get_heroid_list?rarity=0&page=1&per_page=1000');
if (!response.ok) throw new Error(`官网名单读取失败：${response.status}`);
const listText = await response.text();
const list = JSON.parse(listText) as { success: boolean; data: Record<string, { rarity: number }> };
if (!list.success || !list.data) throw new Error('官网名单格式错误');
writeFileSync(resolve(root, 'official-list.json'), listText);
/** 已完成的组合由实际记录恢复，失败项在下次启动时自动补采。 */
const journal = resolve(root, 'panels.jsonl');
const completed = new Set<string>();
if (existsSync(journal))
  for (const line of readFileSync(journal, 'utf8').split('\n').filter(Boolean))
    completed.add((JSON.parse(line) as { key: string }).key);
const tasks: { id: string; awake: number; star: number; level: number; key: string }[] = [];
for (const [id, hero] of Object.entries(list.data))
  for (const awake of [0, ...([2, 3, 4].includes(hero.rarity) ? [1] : [])])
    for (let star = 2; star <= 6; star++)
      for (let level = 1; level <= star * 5 + 10; level++) {
        const key = `${id}:${awake}:${star}:${level}`;
        if (!completed.has(key)) tasks.push({ id, awake, star, level, key });
      }
/** 默认面板优先，完整表仍要求所有组合。并发四个、总请求不超过每秒四十次。 */
tasks.sort(
  (a, b) => Number(b.star === 6 && b.level === 40) - Number(a.star === 6 && a.level === 40),
);
let cursor = 0;
let failures = 0;
let nextRequest = 0;
let cooldown = 0;
/** 一个工作流按全局时钟限速并遵守服务端退避。@returns 采集完成。 */
async function worker(): Promise<void> {
  while (cursor < tasks.length) {
    const task = tasks[cursor++];
    for (let attempt = 0; attempt < 5; attempt++) {
      const due = Math.max(nextRequest, cooldown, Date.now());
      nextRequest = due + 25;
      await sleep(Math.max(0, due - Date.now()));
      try {
        const url =
          host +
          '/get_hero_attr?' +
          new URLSearchParams({
            heroid: task.id,
            awake: String(task.awake),
            star: String(task.star),
            level: String(task.level),
          });
        const result = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if ([429, 503].includes(result.status)) {
          cooldown =
            Date.now() + Math.max(10000, Number(result.headers.get('retry-after') || 10) * 1000);
          throw new Error(`服务端要求退避：${result.status}`);
        }
        if (!result.ok) throw new Error(`HTTP ${result.status}`);
        const raw = await result.text();
        const body = JSON.parse(raw) as { success: boolean; data: Record<string, unknown> };
        const fields = [
          'attack',
          'maxHp',
          'defense',
          'speed',
          'critRate',
          'critPower',
          'debuffEnhance',
          'debuffResist',
        ];
        if (
          !body.success ||
          !body.data ||
          !fields.every(
            (key) => typeof body.data[key] === 'number' && Number.isFinite(body.data[key]),
          )
        )
          throw new Error('官方未返回有效面板');
        const values = fields.map((key) => body.data[key] as number);
        /** 官方 critPower 表示额外暴伤，计算面板使用总暴伤。 */
        values[5] += 1;
        appendFileSync(
          journal,
          JSON.stringify({
            key: task.key,
            values,
            sha256: createHash('sha256').update(raw).digest('hex'),
          }) + '\n',
        );
        completed.add(task.key);
        break;
      } catch (error) {
        if (attempt === 4) {
          failures++;
          appendFileSync(
            resolve(root, 'errors.jsonl'),
            JSON.stringify({ key: task.key, error: String(error) }) + '\n',
          );
        } else await sleep(500 * 2 ** attempt);
      }
    }
    if (cursor % 400 === 0)
      console.info({ completed: completed.size, remaining: tasks.length - cursor, failures });
  }
}
await Promise.all(Array.from({ length: 4 }, () => worker()));
console.info({ completed: completed.size, failures });
if (failures) process.exitCode = 1;
