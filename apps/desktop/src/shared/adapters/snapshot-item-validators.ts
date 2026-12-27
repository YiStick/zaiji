/** @file 角色快照集合元素级深度结构校验：拦截嵌套对象伪装文本或缺失奖励数组导致的渲染期白屏。 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isIdScalar(value: unknown): boolean {
  return isFiniteNumber(value) || typeof value === 'string';
}

function assertOptionalStrings(
  rec: Record<string, unknown>,
  keys: readonly string[],
  ctx: string,
): void {
  for (const key of keys) {
    const val = rec[key];
    if (val !== undefined && val !== null && typeof val !== 'string') {
      throw new Error(`快照${ctx}字段「${key}」格式无效：预期为字符串。`);
    }
  }
}

function assertOptionalFiniteNumbers(
  rec: Record<string, unknown>,
  keys: readonly string[],
  ctx: string,
): void {
  for (const key of keys) {
    const val = rec[key];
    if (val !== undefined && val !== null && !isFiniteNumber(val)) {
      throw new Error(`快照${ctx}字段「${key}」格式无效：预期为有限数字。`);
    }
  }
}

function validateItems(items: Record<string, unknown>[]): void {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const ctx = `「items[${i}]」`;
    if (!isIdScalar(item.id)) {
      throw new Error(`快照${ctx}缺少有效的物品编号 id。`);
    }
    if (!isFiniteNumber(item.amount)) {
      throw new Error(`快照${ctx}数量 amount 必须为有限数字。`);
    }
    assertOptionalStrings(item, ['name', 'description', 'variant', 'category'], ctx);
  }
}

function validateAchievements(list: Record<string, unknown>[]): Record<string, unknown>[] {
  return list.map((raw, i) => {
    const ctx = `「achievements[${i}]」`;
    if (!isFiniteNumber(raw.id)) {
      throw new Error(`快照${ctx}缺少有效的成就编号 id。`);
    }
    assertOptionalStrings(raw, ['name', 'description'], ctx);
    assertOptionalFiniteNumbers(raw, ['current', 'total', 'points'], ctx);
    for (const flag of ['finished', 'claimed'] as const) {
      const v = raw[flag];
      if (v !== undefined && v !== null && typeof v !== 'boolean') {
        throw new Error(`快照${ctx}字段「${flag}」格式无效：预期为布尔值。`);
      }
    }
    if (raw.rewards === undefined || raw.rewards === null) {
      return { ...raw, rewards: [] };
    }
    if (!Array.isArray(raw.rewards)) {
      throw new Error(`快照${ctx}字段「rewards」格式无效：预期为数组。`);
    }
    for (let j = 0; j < raw.rewards.length; j++) {
      const r = raw.rewards[j];
      if (!isPlainRecord(r) || !isFiniteNumber(r.id) || !isFiniteNumber(r.amount)) {
        throw new Error(`快照${ctx}第 ${j + 1} 项奖励缺少有效的 id 或 amount。`);
      }
      assertOptionalStrings(r, ['name'], `${ctx}.rewards[${j}]`);
    }
    return raw;
  });
}

function validateGenericTextItems(
  list: Record<string, unknown>[],
  field: string,
  textKeys: readonly string[],
  requireId: boolean,
): void {
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const ctx = `「${field}[${i}]」`;
    if (requireId && !isIdScalar(item.id)) {
      throw new Error(`快照${ctx}缺少有效的编号 id。`);
    }
    if (item.uid !== undefined && item.uid !== null && !isIdScalar(item.uid)) {
      throw new Error(`快照${ctx}字段「uid」格式无效。`);
    }
    assertOptionalStrings(item, textKeys, ctx);
  }
}

/**
 * 深度校验角色快照中各集合数组内部元素的关键标量与展示文本类型，并将缺省的成就奖励归一为空数组。
 * @param out 已通过顶层数组校验的快照对象副本。
 */
export function validateSnapshotCollectionElements(out: Record<string, unknown>): void {
  if (Array.isArray(out.items)) {
    validateItems(out.items as Record<string, unknown>[]);
  }
  if (Array.isArray(out.achievements)) {
    out.achievements = validateAchievements(out.achievements as Record<string, unknown>[]);
  }
  if (Array.isArray(out.badges)) {
    validateGenericTextItems(
      out.badges as Record<string, unknown>[],
      'badges',
      ['name', 'category', 'description', 'iconName'],
      true,
    );
  }
  if (Array.isArray(out.heroes)) {
    const heroes = out.heroes as Record<string, unknown>[];
    validateGenericTextItems(heroes, 'heroes', ['name', 'nickName'], false);
    for (let i = 0; i < heroes.length; i++) {
      const hero = heroes[i];
      if (hero.heroId !== undefined && hero.heroId !== null && !isIdScalar(hero.heroId)) {
        throw new Error(`快照「heroes[${i}]」字段「heroId」格式无效。`);
      }
      if (hero.heroUid !== undefined && hero.heroUid !== null && !isIdScalar(hero.heroUid)) {
        throw new Error(`快照「heroes[${i}]」字段「heroUid」格式无效。`);
      }
      if (hero.rarity !== undefined && hero.rarity !== null && !isIdScalar(hero.rarity)) {
        throw new Error(`快照「heroes[${i}]」字段「rarity」格式无效：预期为数字或字符串。`);
      }
    }
  }
  if (Array.isArray(out.souls)) {
    validateGenericTextItems(out.souls as Record<string, unknown>[], 'souls', ['name'], false);
  }
  if (Array.isArray(out.hunlings)) {
    validateGenericTextItems(
      out.hunlings as Record<string, unknown>[],
      'hunlings',
      ['name'],
      false,
    );
  }
  if (Array.isArray(out.realm_cards)) {
    validateGenericTextItems(
      out.realm_cards as Record<string, unknown>[],
      'realm_cards',
      ['name', 'description'],
      false,
    );
  }
  if (Array.isArray(out.soul_plans)) {
    validateGenericTextItems(
      out.soul_plans as Record<string, unknown>[],
      'soul_plans',
      ['name', 'groupName'],
      false,
    );
  }
  if (Array.isArray(out.activity_calendar)) {
    const activities = out.activity_calendar as Record<string, unknown>[];
    validateGenericTextItems(
      activities,
      'activity_calendar',
      ['title', 'category', 'start', 'end', 'startTime', 'endTime', 'kind'],
      false,
    );
    for (let i = 0; i < activities.length; i++) {
      const act = activities[i];
      if (act.id !== undefined && act.id !== null && !isIdScalar(act.id)) {
        throw new Error(`快照「activity_calendar[${i}]」字段「id」格式无效：预期为数字或字符串。`);
      }
    }
  }
}
