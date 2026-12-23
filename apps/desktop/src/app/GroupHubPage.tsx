/** @file 4 个一级分组入口页（养成规划 / 数据分析 / 阵容管理 / 工具箱）2.0 导航总览面板。 */
import { Button, Card, ResponsiveGrid } from '@zaiji/ui';
import { PageFrame } from '../shared/components/PageFrame';
import { dispatchClientIntent } from '../shared/stores/window-intent-bus';
import { NavigationIcon } from './components/NavigationIcon';
import type { NavigationItem } from './navigation';
import { navigationGroups } from './navigation';

/** GroupHubPage 组件属性。 */
export interface GroupHubPageProps {
  readonly page: NavigationItem;
  readonly onOpenSection: (section: string) => void;
}

/** 渲染一级分组下的全部子功能卡片矩阵与漫游引导快捷入口。 */
export function GroupHubPage({ page, onOpenSection }: GroupHubPageProps) {
  const items = navigationGroups[page.id] ?? [];

  return (
    <PageFrame
      page={page}
      skeleton="catalog"
      headerVariant="integrated"
      actions={
        <div style={{ display: 'inline-flex', gap: 8 }}>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => dispatchClientIntent({ type: 'start-roaming-tour', tourId: 'shell' })}
          >
            漫游引导
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onOpenSection('help')}>
            帮助与诊断
          </Button>
        </div>
      }
    >
      <ResponsiveGrid preset="cards">
        {items.map((item) => (
          <Card
            key={item.id}
            interactive
            onClick={() => onOpenSection(item.id)}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <NavigationIcon name={item.icon} />
              <strong style={{ fontSize: 'var(--z-type-card)' }}>{item.title}</strong>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--z-type-meta)', color: 'var(--z-text-2)' }}>
              {item.description}
            </p>
          </Card>
        ))}
      </ResponsiveGrid>
    </PageFrame>
  );
}
