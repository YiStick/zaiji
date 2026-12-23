/** @file 将账号原始快照转换为分类列表，保留未读取与空集合的区别。 */
import { fragmentCatalog, realmCardCatalog } from '../../../shared/catalog/assets';
import collaborations from '../../../shared/catalog/data/collaborations.json';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { shikigamiCatalog as catalog } from '../../../shared/catalog/shikigami-catalog';
import type { AccountSnapshot, DataRow } from '../../../shared/types/account-types';
import { appearanceCatalog } from '../../appearance/catalog';
import { buildFragments, buildRealmCards } from '../../assets/asset-mapping';
import { buildHunlings } from '../../assets/hunlings';
import { splitCharacters } from '../../characters/characters';
import { summarizeHeroes } from '../../characters/hero-summary';
import { formatSoulAttrs, soulPosition, soulStar } from '../../souls/souls';
import { nameFragmentItems } from './name-fragment-items';
import { nameResources } from './name-resources';
import { resourceGroups } from './resource-groups';
import { resourceNamesById } from './resource-names';
import { buildSkinFragments, isSkinFragment } from './skin-fragments';
import { isHeldTimedResource } from './timed-resources';

/** 分类列表：null 或 undefined 表示未读取，空数组表示已读取且没有记录。 */
type AccountLists = Record<string, DataRow[] | null | undefined>;

/** 固定资料只构建一次，不随账号切换重复创建名称集合和编号索引。 */
const inventoryNames = new Set(resourceGroups.flatMap((group) => group.names));
const categorizedIds = new Set([
  ...Object.keys(resourceNamesById),
  ...appearanceCatalog.map((entry) => String(entry.id)),
  ...fragmentCatalog.map((definition) => String(definition.shardId)),
  ...realmCardCatalog.map((card) => String(card.id)),
]);
/** 御魂套装编号对应的核实名称，未知套装保留占位名称。 */
const soulNames: Record<string, string> = soulCatalog;

/**
 * 构建账号各分类的展示行，不修改原始快照或静态资料。
 * @param data 当前快照；未选择账号时为空。
 * @returns 式神、御魂、契灵、资源和结界卡的分类列表。
 */
export function buildAccountLists(data: AccountSnapshot | null | undefined): AccountLists {
  /** groups 为角色分类；namedItems 为保留原编号和数量的资源行。 */
  const groups = splitCharacters(data?.heroes);
  const namedItems = nameFragmentItems(nameResources(data?.items), fragmentCatalog, catalog);
  /** heldIds 为实际持有编号；heldBooks 仅归类持有对应碎片时的兑换资源。 */
  const heldIds = new Set(
    namedItems?.filter((item) => item.amount > 0).map((item) => String(item.id)),
  );
  const heldBooks = new Set(
    fragmentCatalog
      .filter((definition) => heldIds.has(String(definition.shardId)))
      .map((definition) => String(definition.bookId)),
  );
  return {
    heroes: Array.isArray(data?.heroes)
      ? summarizeHeroes(groups.heroes, catalog).map((row) => ({
          ...row,
          isCollaboration: Object.hasOwn(collaborations, String(row.heroId)),
        }))
      : null,
    roles: Array.isArray(data?.heroes) ? [...groups.onmyoji, ...groups.champions] : null,
    souls: data?.souls?.map((row) => {
      /** position 只按已验证的装备编号规则计算一次，未知位置不推测。 */
      const position = soulPosition(row.equipId);
      return {
        ...row,
        sourceSoul: row,
        name: row.name || soulNames[String(row.suitId)] || '未识别御魂',
        soulIcon: soulNames[String(row.suitId)] ? `/assets/souls/${row.suitId}.png` : null,
        baseAttrsRaw: row.baseAttrs,
        randomAttrsRaw: row.randomAttrs,
        position: position ? `${position}号位` : '特殊/未识别',
        star: soulStar(row.equipId),
        baseAttrs: formatSoulAttrs(row.baseAttrs),
        randomAttrs: formatSoulAttrs(row.randomAttrs),
      };
    }),
    hunlings: buildHunlings(data?.hunlings),
    items: namedItems?.filter(
      (item) =>
        !categorizedIds.has(String(item.id)) &&
        !heldBooks.has(String(item.id)) &&
        !isSkinFragment(item) &&
        !isHeldTimedResource(item) &&
        !(item.name && inventoryNames.has(item.name)),
    ),
    fragments: buildFragments(data?.items, fragmentCatalog, catalog, collaborations),
    skin_fragments: buildSkinFragments(namedItems),
    realm_cards: buildRealmCards(data?.realm_cards, realmCardCatalog),
  };
}
