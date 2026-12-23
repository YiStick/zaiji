/** @file 顶部「一键提升筛选」三标签待强胚子弹框：分速度、PVE 与满属性多有效胚子独立排序并支持跳转御魂库。 */
import { useMemo, useState } from 'react';
import { Button, Dialog, Input } from '@zaiji/ui';
import type {
  GlobalUpgradeBuckets,
  GlobalUpgradeCategory,
  GlobalUpgradeFilterItem,
} from '../model/upgrade-advisor-types';
import { GlobalUpgradeCard } from './GlobalUpgradeCard';
import type { SoulLibraryJumpTarget } from './LoadoutDetailDrawer';

/** 「一键提升筛选」弹框入参。 */
export interface GlobalUpgradeModalProps {
  /** 是否显示弹框。 */
  readonly open: boolean;
  /** 速度、PVE 与满属性多有效胚子三类分栏数据。 */
  readonly buckets: GlobalUpgradeBuckets;
  /** 关闭弹框回调。 */
  readonly onClose: () => void;
  /** 点击跳转御魂库定位该胚子。 */
  readonly onJumpToSouls?: (target: SoulLibraryJumpTarget) => void;
}

/** PVE 标签内的杠杆过滤模式。 */
type LeverageFilter = 'all' | 'multi';

/** 三大主标签顺序、名称与筛选口径说明。 */
const UPGRADE_TABS: ReadonlyArray<{
  readonly id: GlobalUpgradeCategory;
  readonly label: string;
  readonly hint: string;
  readonly emptyText: string;
}> = [
  {
    id: 'speed',
    label: '速度',
    hint: '仅筛含副速度且尚未歪死的六星 0~14 级胚子；2 号位限主速度（冲头双速），4 号位主命中/抵抗标冲尾，优先全中速半成品与初始 4 腿高副速。',
    emptyText: '当前暂无符合冲速条件的 0~14 级含副速胚子，可清空关键词或刷取招财/火灵等核心套。',
  },
  {
    id: 'pve',
    label: 'PVE',
    hint: '综合未毕业输出矩阵、雪御前速度输出与 18 位常规辅助，严校 2/4/6 主属性与首领固有，按初始有效腿数、最多可中手数、强化未歪度与惠及目标综合排序。',
    emptyText: '当前筛选条件下暂无符合 PVE 补强条件的 0~14 级胚子，可切换筛选或清空关键词。',
  },
  {
    id: 'multiValid',
    label: '满属性多有效胚子',
    hint: '全库扫描六星 0~14 级满 4 条初始副属性、2/4/6 主属性与首领固有对口、含 ≥3 条同流派有效副属性且已强化零歪废属性的极品胚子。',
    emptyText: '当前仓库暂无符合满 4 腿 ≥3 有效且未歪条件的 0~14 级胚子，可清空关键词后再看。',
  },
];

/** 判断单条胚子是否命中关键词（匹配套装名、分类流派标签、主属性、固有与目标名称）。 */
function matchesUpgradeKeyword(entry: GlobalUpgradeFilterItem, keyword: string): boolean {
  if (!keyword) return true;
  if (entry.embryo.suitName.includes(keyword)) return true;
  if (entry.categoryTag?.includes(keyword)) return true;
  if (entry.embryo.mainAttrLabel.includes(keyword)) return true;
  if (entry.embryo.innateAttrLabel?.includes(keyword)) return true;
  return entry.impactedTargets.some((target) => target.targetLabel.includes(keyword));
}

/**
 * 渲染分「速度 / PVE / 满属性多有效胚子」三标签的一键提升筛选弹框。
 * @param props 三类胚子分桶、弹框显隐与跳转回调。
 * @returns 原生无障碍弹框。
 */
export function GlobalUpgradeModal({
  open,
  buckets,
  onClose,
  onJumpToSouls,
}: GlobalUpgradeModalProps) {
  /** activeTab 切换三大主标签；pveFilter 为 PVE 标签内可选一石多鸟开关；keyword 为通用关键词。 */
  const [activeTab, setActiveTab] = useState<GlobalUpgradeCategory>('speed');
  const [pveFilter, setPveFilter] = useState<LeverageFilter>('all');
  const [keyword, setKeyword] = useState('');

  const trimmed = keyword.trim();
  const activeMeta = UPGRADE_TABS.find((tab) => tab.id === activeTab) ?? UPGRADE_TABS[0];
  const currentItems = buckets[activeTab];
  const pveMultiCount = useMemo(
    () => buckets.pve.filter((entry) => entry.leverageCount >= 2).length,
    [buckets.pve],
  );

  const filtered = useMemo(
    () =>
      currentItems.filter((entry) => {
        if (activeTab === 'pve' && pveFilter === 'multi' && entry.leverageCount < 2) return false;
        return matchesUpgradeKeyword(entry, trimmed);
      }),
    [currentItems, activeTab, pveFilter, trimmed],
  );

  return (
    <Dialog
      open={open}
      title="一键提升筛选 · 分方向待强胚子"
      onClose={onClose}
      size="xl"
      closeLabel="关闭"
      className="sa-upgrade-modal"
      footer={
        <>
          <span className="sa-muted">
            严格基于 0~14 级实读强化记录（剩余强化次数 = 5 - floor(等级/3)），与仅清理 +15
            的御魂整理互补
          </span>
          <Button size="sm" variant="primary" onClick={onClose}>
            关闭
          </Button>
        </>
      }
    >
      <div className="sa-dialog-stack">
        <div className="sa-underline-tray" role="tablist" aria-label="一键提升分类切换">
          {UPGRADE_TABS.map((tab) => {
            const count = buckets[tab.id].length;
            const isActive = activeTab === tab.id;
            return (
              <Button
                key={tab.id}
                size="sm"
                variant="ghost"
                role="tab"
                aria-selected={isActive}
                className={`sa-underline-tab sa-num ${isActive ? 'is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {`${tab.label} (${count})`}
              </Button>
            );
          })}
        </div>

        <p className="sa-muted">{activeMeta.hint}</p>

        <div className="sa-toolbar-row">
          {activeTab === 'pve' ? (
            <div className="sa-segmented" role="group" aria-label="PVE 高杠杆胚子筛选">
              <Button
                size="xs"
                variant="ghost"
                className={pveFilter === 'all' ? 'is-active' : ''}
                active={pveFilter === 'all'}
                onClick={() => setPveFilter('all')}
              >
                全部推荐（{buckets.pve.length}）
              </Button>
              <Button
                size="xs"
                variant="ghost"
                className={pveFilter === 'multi' ? 'is-active' : ''}
                active={pveFilter === 'multi'}
                onClick={() => setPveFilter('multi')}
              >
                一石多鸟 ≥2 项（{pveMultiCount}）
              </Button>
            </div>
          ) : (
            <span className="sa-muted sa-num">{`当前展示 ${filtered.length} / ${currentItems.length} 颗待强胚子`}</span>
          )}
          <Input
            type="search"
            controlSize="sm"
            className="sa-speed-search"
            value={keyword}
            placeholder="搜索套装、流派或目标名称…"
            aria-label="搜索待强胚子套装、流派或目标"
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="sa-subcard sa-muted">{activeMeta.emptyText}</div>
        ) : (
          <div className="sa-embryo-list">
            {filtered.map((entry) => (
              <GlobalUpgradeCard
                key={`${activeTab}:${entry.embryo.uid}`}
                entry={entry}
                activeTab={activeTab}
                onJumpToSouls={onJumpToSouls}
              />
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
