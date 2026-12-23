/**
 * @file 客户端主窗口入口：首行锁定 CSS 层叠管线、注入首屏防白闪外观令牌与游戏图片提供器并挂载应用。
 */
import './shared/styles/index.css';
import { createRoot } from 'react-dom/client';
import { GameAssetImageProvider } from '@zaiji/game-assets';
import { App } from './app/App';
import { ClientStartup } from './app/components/ClientStartup';
import { AssetImage } from './shared/components/AssetImage';
import { installGlobalErrorHandlers } from './shared/logging/client-logger';
import { syncAppearanceFromStorage } from './shared/stores/appearance-store';

syncAppearanceFromStorage();
installGlobalErrorHandlers();

/** root 是应用挂载节点，缺失时应明确报告页面配置错误。 */
const root = document.getElementById('root');
if (!root) throw new Error('应用根节点不存在');
createRoot(root).render(
  <GameAssetImageProvider ImageComponent={AssetImage}>
    <ClientStartup>
      <App />
    </ClientStartup>
  </GameAssetImageProvider>,
);
