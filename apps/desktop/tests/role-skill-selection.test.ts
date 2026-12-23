/**
 * @file 验证阴阳师及英杰技能按角色和真实实例等级关联资料。
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { selectRoleSkills } from '../src/shared/catalog/role-skill-selection.ts';

/**
 * details 是角色技能资料；names 提供缺少详情时的名称回退。
 */
const details = new Map([['10:1003', { id: '1003', name: '基础术式', levels: [] }]]);
const names = { 10: { 1004: '符咒·生' } };

test('角色技能沿用实例等级，缺少说明时保留技能名称', () => {
  /**
   * row 模拟读取到的同一角色的技能列表。
   */
  const row = {
    heroId: 10,
    skills: [
      { skill_id: 1003, level: 5 },
      { skill_id: 1004, level: 2 },
    ],
  };
  /**
   * result 保留两个真实等级，并区分有无详情。
   */
  const result = selectRoleSkills(row, details, names);
  assert.ok(result);
  assert.equal(result[0].level, 5);
  assert.equal(result[0].detail?.name, '基础术式');
  assert.equal(result[1].level, 2);
  assert.equal(result[1].name, '符咒·生');
  assert.equal(result[1].detail, undefined);
});

test('不同角色的技能资料不混用，缺失等级不虚构', () => {
  /**
   * row 含其他角色的同编号技能及未读取等级。
   */
  const row = { heroId: 11, skills: [{ skill_id: 1003, level: null }] };
  const result = selectRoleSkills(row, details, names);
  assert.ok(result);
  assert.equal(result[0].detail, undefined);
  assert.equal(result[0].level, null);
  assert.equal(selectRoleSkills({ heroId: 10 }, details, names), null);
});

test('无法升级的技能保留读取等级并标记无需展示等级', () => {
  /**
   * source 是游戏确认无法升级的技能资料，row 是账号实际读取的记录。
   */
  const source = new Map([['10:1026', { name: '狐言·一式', ungradable: true }]]);
  const row = { heroId: 10, skills: [{ skill_id: 1026, level: 1 }] };
  const result = selectRoleSkills(row, source, names);
  assert.ok(result);
  assert.equal(result[0].level, 1);
  assert.equal(result[0].noLevel, true);
});
