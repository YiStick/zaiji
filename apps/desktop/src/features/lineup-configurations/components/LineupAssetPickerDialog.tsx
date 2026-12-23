/**
 * @file 通用游戏资产网格选择器弹窗（复用 @zaiji/ui Dialog）：支持式神（全稀有度页签）、御魂与契灵选择。
 */
import { memo, useMemo, useState } from 'react';
import { Button, Dialog, Input } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import { matchesRarityTab } from '../utils/lineup-display';
import {
  BOSS_SOUL_IDS,
  CONTRACT_SPIRIT_MAP,
  SHIKIGAMI_RARITY_TABS,
  SOUL_NAME_MAP,
} from '../utils/lineup-display-data';

/** 资产选择器的请求种类。 */
export type AssetPickerKind = 'shikigami' | 'soul' | 'hunling';

/** 资产选择器弹窗入参。 */
interface LineupAssetPickerDialogProps {
  /** 选择器类型与弹窗标题。 */
  readonly kind: AssetPickerKind;
  readonly title: string;
  /** 当前已选中的资产编号（用于高亮）。 */
  readonly currentValue: string | number | null;
  /** 选中资产后的回调（传出字符串或数字编号）。 */
  readonly onSelect: (value: string) => void;
  /** 关闭弹窗回调。 */
  readonly onClose: () => void;
}

/** 式神图鉴预整理列表，按编号倒序让新式神靠前展示。 */
const SHIKIGAMI_ITEMS = Object.entries(shikigamiCatalog)
  .map(([id, entry]) => ({
    id,
    name: entry.name ?? `式神 #${id}`,
    rarity: entry.rarity ?? '',
    avatar: entry.avatar ?? `/assets/shikigami/${id}.png`,
  }))
  .sort((left, right) => Number(right.id) - Number(left.id));

/** 御魂目录预整理列表。 */
const SOUL_ITEMS = Object.entries(SOUL_NAME_MAP).map(([id, name]) => ({
  id,
  name,
  isBoss: BOSS_SOUL_IDS.has(id),
  icon: `/assets/souls/${id}.png`,
}));

/** 契灵目录（编号 100~107）。 */
const HUNLING_ITEMS = Object.entries(CONTRACT_SPIRIT_MAP)
  .filter(([id]) => Number(id) >= 100)
  .map(([id, info]) => ({
    id,
    name: info.name,
    desc: info.desc,
    icon: `/assets/hunlings/${id}-game.png`,
  }));

/**
 * 渲染式神/御魂/契灵网格选择弹窗。
 * @param props 资产类型、当前值及回调。
 * @returns 原生模态详情弹窗。
 */
export const LineupAssetPickerDialog = memo(function LineupAssetPickerDialog({
  kind,
  title,
  currentValue,
  onSelect,
  onClose,
}: LineupAssetPickerDialogProps) {
  /** query 为关键词搜索，rarityTab 为式神稀有度过滤，soulTab 为御魂分组过滤。 */
  const [query, setQuery] = useState('');
  const [rarityTab, setRarityTab] = useState<string>('全部');
  const [soulTab, setSoulTab] = useState<'all' | 'normal' | 'boss'>('all');
  const currentStr = currentValue === null ? '' : String(currentValue);
  const keyword = query.trim().toLowerCase();

  /** 过滤当前类别资产列表。 */
  const visibleItems = useMemo(() => {
    if (kind === 'shikigami') {
      return SHIKIGAMI_ITEMS.filter((item) => {
        if (!matchesRarityTab(item.id, item.rarity, rarityTab)) return false;
        return !keyword || item.name.toLowerCase().includes(keyword) || item.id.includes(keyword);
      }).map((item) => ({
        id: item.id,
        name: item.name,
        meta: item.rarity || '式神',
        image: item.avatar,
        square: false,
      }));
    }
    if (kind === 'soul') {
      return SOUL_ITEMS.filter((item) => {
        if (soulTab === 'normal' && item.isBoss) return false;
        if (soulTab === 'boss' && !item.isBoss) return false;
        return !keyword || item.name.toLowerCase().includes(keyword) || item.id.includes(keyword);
      }).map((item) => ({
        id: item.id,
        name: item.name,
        meta: item.isBoss ? '首领2' : '常规',
        image: item.icon,
        square: true,
      }));
    }
    return HUNLING_ITEMS.filter(
      (item) =>
        !keyword || item.name.toLowerCase().includes(keyword) || item.desc.includes(keyword),
    ).map((item) => ({
      id: item.id,
      name: item.name,
      meta: '契灵',
      image: item.icon,
      square: true,
    }));
  }, [kind, keyword, rarityTab, soulTab]);

  return (
    <Dialog open title={title} onClose={onClose} closeLabel="关闭" size="xl" className="lc-dialog">
      <div className="lc-dialog-stack">
        <div className="lc-picker-toolbar">
          <Input
            type="search"
            controlSize="sm"
            className="lc-picker-search"
            aria-label="搜索资产名称"
            placeholder="输入名称或编号搜索..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {kind === 'shikigami' && (
            <div className="lc-cat-chips" role="tablist" aria-label="稀有度筛选">
              {SHIKIGAMI_RARITY_TABS.map((tab) => (
                <Button
                  key={tab}
                  size="xs"
                  variant="ghost"
                  role="tab"
                  aria-selected={rarityTab === tab}
                  className={`lc-cat-chip${rarityTab === tab ? ' is-active' : ''}`}
                  onClick={() => setRarityTab(tab)}
                >
                  {tab}
                </Button>
              ))}
            </div>
          )}
          {kind === 'soul' && (
            <div className="lc-cat-chips" role="tablist" aria-label="御魂类型筛选">
              {(
                [
                  ['all', '全部'],
                  ['normal', '常规四件套'],
                  ['boss', '首领两件套'],
                ] as const
              ).map(([tabId, label]) => (
                <Button
                  key={tabId}
                  size="xs"
                  variant="ghost"
                  role="tab"
                  aria-selected={soulTab === tabId}
                  className={`lc-cat-chip${soulTab === tabId ? ' is-active' : ''}`}
                  onClick={() => setSoulTab(tabId)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>
        <div className="lc-picker-grid">
          {visibleItems.map((item) => (
            <Button
              key={item.id}
              size="auto"
              variant="ghost"
              className={`lc-picker-tile${item.id === currentStr ? ' is-active' : ''}`}
              onClick={() => {
                onSelect(item.id);
                onClose();
              }}
            >
              <AssetImage
                src={item.image}
                alt={item.name}
                width={44}
                height={44}
                className={`lc-picker-img${item.square ? ' lc-picker-img--square' : ''}`}
              />
              <span className="lc-picker-name">{item.name}</span>
              <span className="lc-picker-meta">{item.meta}</span>
            </Button>
          ))}
        </div>
      </div>
    </Dialog>
  );
});
