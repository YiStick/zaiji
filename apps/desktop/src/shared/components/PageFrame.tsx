/** @file 委托 @zaiji/ui PageContainer 与 PageHeader 提供统一页面骨架、密度与开放式标题区。 */
import type { ComponentProps, ReactNode } from 'react';
import { PageContainer, PageHeader, type PageSkeletonKind } from '@zaiji/ui';
import type { PageDefinition } from '../page-definitions';

type PageHeaderVariant = NonNullable<ComponentProps<typeof PageHeader>['variant']>;

/** 页面框架的输入，页面资料与导航共用，内容由功能组合。 */
interface PageFrameProps {
  /** 稳定名称、用途说明和布局类型。 */
  readonly page: PageDefinition;
  /** 当前页面的业务内容。 */
  readonly children: ReactNode;
  /** 功能内部样式的命名空间。 */
  readonly className?: string;
  /** 页面级操作，不放入分区内部动作。 */
  readonly actions?: ReactNode;
  /** 标题右侧紧邻的统计胶囊槽位。 */
  readonly meta?: ReactNode;
  /** 引导页的可选非交互装饰。 */
  readonly decoration?: ReactNode;
  /** 四类标准页面骨架预设（未指定时按 page.variant 自动映射）。 */
  readonly skeleton?: PageSkeletonKind;
  /** 顶头形态（integrated / compact / studio-bar）。 */
  readonly headerVariant?: PageHeaderVariant;
  /** 是否开启全出血铺满模式（无最大宽度与外圈留白，供全屏地图等画布页使用）。 */
  readonly fullBleed?: boolean;
}

/** 组合共享 @zaiji/ui 骨架容器与开放式标题栏。@param props 页面定义及业务插槽。@returns 单个功能页。 */
export function PageFrame({
  page,
  children,
  className = '',
  actions,
  meta,
  decoration,
  skeleton,
  headerVariant,
  fullBleed = false,
}: PageFrameProps) {
  const resolvedSkeleton: PageSkeletonKind =
    skeleton ?? (page.variant === 'workspace' ? 'studio' : 'catalog');
  const resolvedHeaderVariant: PageHeaderVariant =
    headerVariant ?? (resolvedSkeleton === 'studio' ? 'compact' : 'integrated');

  return (
    <PageContainer
      skeleton={resolvedSkeleton}
      fullBleed={fullBleed}
      className={`content page-frame page--${page.variant} ${className}`.trim()}
    >
      <PageHeader
        title={page.title}
        subtitle={page.description}
        meta={meta}
        variant={resolvedHeaderVariant}
        actions={
          actions || decoration ? (
            <>
              {actions}
              {decoration && (
                <div className="page-heading-decoration" aria-hidden="true">
                  {decoration}
                </div>
              )}
            </>
          ) : undefined
        }
      />
      <div className="page-body">{children}</div>
    </PageContainer>
  );
}

export type { PageFrameProps };
