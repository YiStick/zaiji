/** @file 资料查询与工具箱页面按需加载，推荐资料不进入客户端启动依赖。 */
import { lazy, Suspense } from 'react';
import { LazyPageFallback } from '../shared/components/LazyPageFallback';
import { LoadBoundary } from '../shared/components/LoadBoundary';

/** 本地日历、题库、工具箱和阵容资料各自按需加载。 */
const referencePages = {
  'growth-calendar': lazy(() =>
    import('../features/growth-calendar/GrowthCalendarPage').then((module) => ({
      default: module.GrowthCalendarPage,
    })),
  ),
  fengmo: lazy(() =>
    import('../features/fengmo/FengmoPage').then((module) => ({ default: module.FengmoPage })),
  ),
  'virtual-location': lazy(() =>
    import('../features/virtual-location/VirtualLocationPage').then((module) => ({
      default: module.VirtualLocationPage,
    })),
  ),
  'lineup-recommendations': lazy(() =>
    import('../features/lineup-recommendations/LineupRecommendationsPage').then((module) => ({
      default: module.LineupRecommendationsPage,
    })),
  ),
  'creator-recommendations': lazy(() =>
    import('../features/creator-recommendations/CreatorRecommendationsPage').then((module) => ({
      default: module.CreatorRecommendationsPage,
    })),
  ),
};

/** 已登记的独立资料与工具页面。 */
interface ReferencePagesProps {
  /** 由应用导航传入的页面编号。 */
  readonly section: keyof typeof referencePages;
  /** 可选的应用内跳转回调，供博主推荐与站内其他页面联动。 */
  readonly onOpenSection?: (section: string) => void;
}

/** 渲染资料或工具页。@param props 当前页面编号及可选跳转回调。@returns 具有加载与错误边界的页面。 */
export function ReferencePages({ section, onOpenSection }: ReferencePagesProps) {
  /** 博主推荐页支持站内跳转，其余资料与工具页无外部入参。 */
  let content = null;
  if (section === 'creator-recommendations') {
    const CreatorPage = referencePages['creator-recommendations'];
    content = <CreatorPage onOpenSection={onOpenSection} />;
  } else {
    const StaticPage = referencePages[section];
    content = <StaticPage />;
  }

  const skeleton =
    section === 'virtual-location' ? 'studio' : section === 'fengmo' ? 'utility' : 'catalog';

  return (
    <LoadBoundary key={section}>
      <Suspense fallback={<LazyPageFallback label="本地资料" skeleton={skeleton} />}>
        {content}
      </Suspense>
    </LoadBoundary>
  );
}
