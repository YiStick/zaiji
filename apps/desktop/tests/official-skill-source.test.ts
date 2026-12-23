/** @file 验证外部技能证据的损坏拒绝、觉醒增量合并与同编号变化阶段隔离。 */
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { ok } from 'node:assert/strict';
import { afterEach, expect, it } from 'vitest';
import {
  loadOfficialSources,
  officialRelatedSkills,
  officialUpgrades,
  type OfficialSkill,
} from '../tools/skill-reference/official-source';

/** directories 仅保存本测试创建的独立目录，结束后精确清理。 */
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    ok(dirname(resolve(directory)) === resolve(tmpdir()));
    ok(basename(directory).startsWith('zaiji-official-skill-test-'));
    rmSync(directory, { recursive: true });
  }
});

/** 创建原始响应与哈希清单。@param payloads 两个形态响应。@returns 测试专属目录。 */
function fixture(payloads: unknown[]): string {
  /** directory 位于系统临时目录，固定前缀由 mkdtemp 生成唯一后缀。 */
  const directory = mkdtempSync(join(tmpdir(), 'zaiji-official-skill-test-'));
  directories.push(directory);
  /** hashes 为本测试写入的两个响应建立独立的内容校验。 */
  const hashes = payloads.map((payload, awake) => {
    /** raw 是原始序列化字节，清单与文件必须使用同一内容。 */
    const raw = JSON.stringify(payload);
    writeFileSync(join(directory, `1-${awake}.json`), raw);
    return {
      id: '1',
      awake,
      url: `https://g37simulator.webapp.163.com/test?awake=${awake}`,
      sha256: createHash('sha256').update(raw).digest('hex'),
    };
  });
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify({ hashes, errors: [] }));
  return directory;
}

/** skill 采用最小有效结构；数值只用于验证资料合并，不代表游戏技能。 */
const skill: OfficialSkill = { name: '测试', normaldesc: '基础', desc: ['Lv.2新增机制'] };

it('觉醒仅给出变更时继承基础技能，并覆盖真正变化的技能', () => {
  /** directory 和 awakened 分别为采集替身与完整觉醒技能集合。 */
  const directory = fixture([
    { success: true, data: { '11': skill, '12': skill } },
    { success: true, data: { '12': { ...skill, normaldesc: '觉醒增强' }, add: '技能增强' } },
  ]);
  const awakened = loadOfficialSources(directory).get('1:1');
  expect(awakened?.get('11')?.normaldesc).toBe('基础');
  expect(awakened?.get('12')?.normaldesc).toBe('觉醒增强');
  expect(awakened?.size).toBe(2);
});

it('原始响应被修改时拒绝同步，失败响应也不能作为空技能资料接受', () => {
  /** directory 模拟采集后被修改的文件；failed 模拟接口本身返回失败。 */
  const directory = fixture([{ success: true, data: { '11': skill } }]);
  writeFileSync(join(directory, '1-0.json'), JSON.stringify({ success: true, data: {} }));
  expect(() => loadOfficialSources(directory)).toThrow();
  const failed = fixture([{ success: false, data: {} }]);
  expect(() => loadOfficialSources(failed)).toThrow();
});

it('同一编号在不同变化阶段有不同正文时全部保留，不以编号覆盖', () => {
  /** stages 以同一编号的两段不同正文验证不会互相覆盖。 */
  const stages = officialRelatedSkills({
    ...skill,
    extra_skills: [
      { ...skill, skill_id: 14, normaldesc: '阶段一' },
      { ...skill, skill_id: 14, normaldesc: '阶段二' },
    ],
  });
  expect(stages.map((item) => item.skill.normaldesc)).toEqual(['阶段一', '阶段二']);
  expect(new Set(stages.map((item) => item.key)).size).toBe(2);
});

it('升级等级以原文为准，无法识别时停止，不按数组位置猜测', () => {
  expect(officialUpgrades({ ...skill, desc: ['Lv.5新增转换'] })).toEqual([
    { level: 5, upgrade: '新增转换' },
  ]);
  expect(() => officialUpgrades({ ...skill, desc: ['新增转换'] })).toThrow();
});
