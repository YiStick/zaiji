/** @file 渲染「检测到被分解的式神」与「图鉴未收录」预警卡片，品级标复用原版 RarityBadge。 */
import { GAME_RARITY_STYLES, RarityBadge } from '@zaiji/game-assets';
import { Badge, NoticeBanner } from '@zaiji/ui';
import type { HeroAlertGroup, HeroOverviewDataState } from '../model/hero-overview-types';

/** HeroOverviewAlerts 组件输入契约。 */
export interface HeroOverviewAlertsProps {
  /** 历史图鉴读取状态。 */
  readonly collectionState: HeroOverviewDataState;
  /** 历史图鉴读取错误信息（仅在失败态展示）。 */
  readonly collectionError?: string | null;
  /** 检测到被分解的高阶/联动式神分组。 */
  readonly decomposed: {
    readonly total: number;
    readonly groups: readonly HeroAlertGroup[];
  };
  /** 图鉴未收录的全部稀有度式神分组。 */
  readonly uncollected: {
    readonly total: number;
    readonly groups: readonly HeroAlertGroup[];
  };
}

/**
 * 渲染预警行首品级标识：原版品级采用 RarityBadge 美术字，联动与呱保留语义胶囊。
 * @param group 当前预警分组。
 * @param tone 预警卡片语义色。
 * @returns 行首品级标识节点。
 */
function renderAlertTag(group: HeroAlertGroup, tone: 'danger' | 'warning') {
  if (Object.hasOwn(GAME_RARITY_STYLES, group.category)) {
    return (
      <span className="hero-alert-rarity-chip">
        <RarityBadge rarity={group.category} size="sm" />
      </span>
    );
  }
  return (
    <Badge tone={tone} className="hero-alert-tag">
      {group.label}
    </Badge>
  );
}

/**
 * 渲染式神已分解检测卡与图鉴未收录卡；历史图鉴未读取或失败时诚实提示，不伪造清单。
 * @param props 图鉴读取状态、错误信息及两组预警清单。
 * @returns 预警区节点；无须提示时返回 null。
 */
export function HeroOverviewAlerts({
  collectionState,
  collectionError,
  decomposed,
  uncollected,
}: HeroOverviewAlertsProps) {
  if (collectionState === 'failed') {
    return (
      <NoticeBanner tone="danger">历史图鉴读取失败：{collectionError ?? '未知错误'}</NoticeBanner>
    );
  }
  if (collectionState === 'unread') {
    return (
      <NoticeBanner tone="info">
        当前快照未读取历史图鉴，无法检测已被分解式神与图鉴未收录清单；重新读取角色后自动展示。
      </NoticeBanner>
    );
  }
  if (decomposed.total === 0 && uncollected.total === 0) return null;

  return (
    <div className="hero-overview-alerts">
      {decomposed.total > 0 && (
        <section
          className="hero-alert-card hero-alert-card--danger"
          aria-label="检测到被分解的式神"
        >
          <header className="hero-alert-header">
            <h3 className="hero-alert-title">检测到被分解的式神</h3>
            <Badge tone="danger">共 {decomposed.total} 只</Badge>
          </header>
          <p className="hero-alert-sub">以下式神图鉴已收录，但当前式神列表中不存在</p>
          <div className="hero-alert-rows">
            {decomposed.groups.map((group) => (
              <div key={group.category} className="hero-alert-row">
                {renderAlertTag(group, 'danger')}
                <span className="hero-alert-names">
                  {group.heroes.map((hero) => hero.name).join('、')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {uncollected.total > 0 && (
        <section className="hero-alert-card hero-alert-card--warning" aria-label="图鉴未收录">
          <header className="hero-alert-header">
            <h3 className="hero-alert-title">图鉴未收录</h3>
            <Badge tone="warning">缺 {uncollected.total} 只</Badge>
          </header>
          <div className="hero-alert-rows">
            {uncollected.groups.map((group) => (
              <div key={group.category} className="hero-alert-row">
                {renderAlertTag(group, 'warning')}
                <span className="hero-alert-names">
                  {group.heroes.map((hero) => hero.name).join('、')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
