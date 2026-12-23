/** @file 校验网易技能原始响应的哈希，并合并基础形态与觉醒增量。 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ok } from 'node:assert/strict';

/** 官网一项技能，附带变化技能同样保留正文与升级说明。 */
export interface OfficialSkill {
  /** 技能名称。 */
  name: string;
  /** 基础技能正文，不能当作已经合并升级效果的满级描述。 */
  normaldesc: string;
  /** 各级升级条文，等级由原文 Lv. 标记确定。 */
  desc: string[];
  /** 变化技能及其真实编号。 */
  extra_skills?: (OfficialSkill & { skill_id: number })[];
}

/** 采集清单中的一次请求。 */
interface SourceEntry {
  /** 式神编号与觉醒状态。 */
  id: string;
  awake: number;
  /** 请求地址与原始响应的 SHA-256。 */
  url: string;
  sha256: string;
}

/** 判断外部值是否为对象。@param value 外部值。@returns 是否可按字段读取。 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 校验官网技能结构。@param value 原始技能。@returns 是否具有完整正文与升级列表。 */
function isSkill(value: unknown): value is OfficialSkill {
  if (!isObject(value)) return false;
  if (typeof value.name !== 'string' || typeof value.normaldesc !== 'string') return false;
  if (!Array.isArray(value.desc) || !value.desc.every((item) => typeof item === 'string'))
    return false;
  return (
    value.extra_skills === undefined ||
    (Array.isArray(value.extra_skills) &&
      value.extra_skills.every(
        (item: unknown) => isObject(item) && Number.isInteger(item.skill_id) && isSkill(item),
      ))
  );
}

/**
 * 读取有哈希记录的离线官网资料；觉醒响应是增量，不能独立替换基础资料。
 * @param directory 保存清单及原始响应的目录。
 * @returns 按“式神:觉醒状态”索引的完整技能映射。
 */
export function loadOfficialSources(directory: string): Map<string, Map<string, OfficialSkill>> {
  /** manifest 保留采集边界；没有成功响应的采集不进入同步。 */
  const manifest: unknown = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'));
  ok(isObject(manifest) && Array.isArray(manifest.hashes));
  ok(Array.isArray(manifest.errors) && manifest.errors.length === 0);
  /** responses 保留每个形态的原始增量。 */
  const responses = new Map<string, Map<string, OfficialSkill>>();
  for (const entry of manifest.hashes as unknown[]) {
    ok(isObject(entry) && typeof entry.id === 'string' && /^\d+$/.test(entry.id));
    ok([0, 1].includes(Number(entry.awake)));
    ok(typeof entry.url === 'string' && typeof entry.sha256 === 'string');
    /** source 是通过结构校验的单次采集记录；raw 是未改写的响应。 */
    const source = entry as unknown as SourceEntry;
    const raw = readFileSync(join(directory, `${source.id}-${source.awake}.json`));
    ok(createHash('sha256').update(raw).digest('hex') === source.sha256, source.url);
    /** payload 必须是官方成功响应；非数字字段属于觉醒附加说明。 */
    const payload: unknown = JSON.parse(raw.toString('utf8'));
    ok(isObject(payload) && payload.success === true && isObject(payload.data), source.url);
    const skills = new Map<string, OfficialSkill>();
    for (const [id, value] of Object.entries(payload.data)) {
      if (!/^\d+$/.test(id)) continue;
      ok(isSkill(value), `${source.id}/${id} 技能结构不完整`);
      skills.set(id, value);
    }
    responses.set(`${source.id}:${source.awake}`, skills);
  }
  /** merged 中的觉醒形态继承基础技能，再覆盖真正变化的技能。 */
  const merged = new Map<string, Map<string, OfficialSkill>>();
  for (const [key, skills] of responses) {
    const [hero, awake] = key.split(':');
    const base = responses.get(`${hero}:0`);
    ok(base, `${hero} 缺少基础响应`);
    merged.set(key, awake === '1' ? new Map([...base, ...skills]) : new Map(skills));
  }
  return merged;
}

/** 读取升级条文。@param skill 官方技能。@returns 原文标记等级与去除前缀的说明。 */
export function officialUpgrades(skill: OfficialSkill): { level: number; upgrade: string }[] {
  return skill.desc.map((text) => {
    /** match 必须带真实等级，禁止按数组位置猜测。 */
    const match = /^Lv\.(\d+)\s*([\s\S]*)$/.exec(text);
    ok(match, `无法识别升级等级：${text}`);
    return { level: Number(match[1]), upgrade: match[2] };
  });
}

/**
 * 展开变化技能树；同一编号可能代表不同阶段，保留路径而不能只按编号覆盖。
 * @param source 当前技能。
 * @param prefix 上级变化路径，入口为空。
 * @returns 路径唯一的关联键及原始技能。
 */
export function officialRelatedSkills(
  source: OfficialSkill,
  prefix = '',
): { key: string; id: number; skill: OfficialSkill }[] {
  return (source.extra_skills ?? []).flatMap((skill, index) => {
    /** path 区分犬夜叉等同编号的不同变化阶段。 */
    const path = prefix ? `${prefix}.${index}` : String(index);
    return [
      { key: `official-skill:${path}:${skill.skill_id}`, id: skill.skill_id, skill },
      ...officialRelatedSkills(skill, path),
    ];
  });
}
