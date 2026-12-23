/** @file 将已归档核对的官网正文与升级说明补入本地技能，不生成推测的满级合并描述。 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ok } from 'node:assert/strict';
import type { SkillDetail } from '../../src/shared/catalog/skill-model.ts';
import {
  loadOfficialSources,
  officialRelatedSkills,
  officialUpgrades,
  type OfficialSkill,
} from './official-source.ts';

/** 归档日期固定，下一次更新另存目录，避免破坏历史证据。 */
const sourceDirectory = resolve('references/official-skills/2026-11-07');
const dataDirectory = resolve('src/shared/catalog/data/skill-details');
const sources = loadOfficialSources(sourceDirectory);
/** matched、unmatched 与 changed 记录同步范围，不把接口缺项当作应删除内容。 */
let matched = 0;
let changed = 0;
const unmatched: string[] = [];
/** outputs 在全部资料校验成功之后统一写入，避免结构错误造成半次更新。 */
const outputs = new Map<string, string>();
const files = readdirSync(dataDirectory).filter((name) => /^skills-\d+\.json$/.test(name));
/** nextShard 只为需要拆分的关联技能资料分配新分片，不覆盖既有文件。 */
let nextShard = Math.max(...files.map((file) => Number(file.match(/\d+/)?.[0]))) + 1;

/**
 * 将变化技能加入关联说明，保留其独立的升级资料。
 * @param detail 当前本地技能。
 * @param source 当前官网技能。
 * @returns 无返回值，更新当前资料的关联说明。
 */
function supplementRelated(detail: SkillDetail, source: OfficialSkill): void {
  /** related 保留全部变化阶段，清除旧的编号归并项及上次同步结果再补回。 */
  const related = officialRelatedSkills(source);
  const relatedIds = new Set(related.map((item) => String(item.id)));
  detail.effects ??= {};
  for (const key of Object.keys(detail.effects)) {
    /** 旧资料可能以每个等级重复引用同一变化技能，全部由官网变化树替代。 */
    const match = /^skill:(\d+):\d+$/.exec(key);
    if (key.startsWith('official-skill:') || (match && relatedIds.has(match[1])))
      delete detail.effects[key];
  }
  for (const { key, id, skill } of related) {
    delete detail.effects[`skill:${id}:1`];
    detail.effects[key] = {
      name: skill.name,
      description: skill.normaldesc,
      upgrades: Object.fromEntries(
        officialUpgrades(skill).map((item) => [item.level, item.upgrade]),
      ),
    };
  }
}

for (const file of files) {
  /** original 用于保持无变更文件不写入；records 保留原有分片次序。 */
  const path = join(dataDirectory, file);
  const original = readFileSync(path, 'utf8');
  const records = JSON.parse(original) as SkillDetail[];
  ok(Array.isArray(records));
  for (const detail of records) {
    /** SP、UR 等无觉醒分支的式神沿用官网基础形态。 */
    const skills =
      sources.get(`${detail.heroId}:${Number(detail.awakened)}`) ??
      sources.get(`${detail.heroId}:0`);
    const source = skills?.get(detail.id ?? '');
    if (!source) {
      unmatched.push(`${detail.heroId}:${detail.id}`);
      continue;
    }
    matched++;
    detail.baseDescription = source.normaldesc;
    /** upgrades 采用官网原文，不用字符串替换推导每一级完整正文。 */
    const upgrades = officialUpgrades(source);
    for (const level of detail.levels ?? []) {
      delete level.description;
      if (level.level > 1) {
        const upgrade = upgrades.find((item) => item.level === level.level);
        ok(upgrade, `${detail.heroId}/${detail.id}/${level.level} 官网升级资料缺失`);
        level.upgrade = upgrade.upgrade;
      }
    }
    supplementRelated(detail, source);
    /** 同式神的关联技能也保留基础与升级；未知的状态定义继续沿用原始资料。 */
    for (const [key, effect] of Object.entries(detail.effects ?? {})) {
      const match = /^skill:(\d+):\d+$/.exec(key);
      const reference = match ? skills?.get(match[1]) : undefined;
      if (!reference) continue;
      /** 同一关联技能不按旧展开等级重复展示，升级在独立参考中保留。 */
      delete detail.effects?.[key];
      detail.effects![`skill:${match![1]}:1`] = {
        ...effect,
        description: reference.normaldesc,
        upgrades: Object.fromEntries(
          officialUpgrades(reference).map((item) => [item.level, item.upgrade]),
        ),
      };
    }
  }
  /** groups 按完整技能记录拆分，不压缩字段以规避行数限制。 */
  const groups: SkillDetail[][] = [[]];
  for (const detail of records) {
    ok(
      JSON.stringify([detail], null, 2).split('\n').length <= 200,
      `${file}/${detail.id} 需拆分职责`,
    );
    const current = groups.at(-1)!;
    if (JSON.stringify([...current, detail], null, 2).split('\n').length > 200)
      groups.push([detail]);
    else current.push(detail);
  }
  for (const [index, group] of groups.entries()) {
    const destination = index === 0 ? path : join(dataDirectory, `skills-${nextShard++}.json`);
    const output = `${JSON.stringify(group, null, 2)}\n`;
    if (index > 0 || output !== original) outputs.set(destination, output);
  }
}
ok(
  unmatched.every((key) => ['611:6114', '611:6115'].includes(key)),
  unmatched.join(', '),
);
for (const [path, output] of outputs) {
  writeFileSync(path, output);
  changed++;
}
console.info(JSON.stringify({ matched, changedFiles: changed, preservedLocalOnly: unmatched }));
