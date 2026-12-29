/** @file 独立桌宠透明窗口入口：首行锁定 @zaiji/ui 令牌与层叠顺序、接入五档开源字风映射并保持画布背景透明。 */
import '@zaiji/ui/styles/tokens-foundation.css';
import '@zaiji/ui/styles/fonts-onmyoji.css';
import '@zaiji/ui/styles/base-reset.css';
import '@zaiji/ui/styles/skins.css';
import '@zaiji/ui/styles/patterns-fan-menu.css';
import './features/desktop-pet/styles/pet-window.css';
import { createRoot } from 'react-dom/client';
import { GameAssetImageProvider } from '@zaiji/game-assets';
import { DesktopPet } from './features/desktop-pet/DesktopPet';
import { AssetImage } from './shared/components/AssetImage';
import { installGlobalErrorHandlers } from './shared/logging/client-logger';
import { syncAppearanceFromStorage, useAppearanceStore } from './shared/stores/appearance-store';

syncAppearanceFromStorage();
installGlobalErrorHandlers();

/** 透明桌宠外壳：订阅主窗广播的外观变更以实时驱动右键菜单与台词气泡皮肤。 */
function PetWindowApp() {
  useAppearanceStore();
  return (
    <GameAssetImageProvider ImageComponent={AssetImage}>
      <div style={{ height: '100%' }}>
        <DesktopPet />
      </div>
    </GameAssetImageProvider>
  );
}

/** root 为独立桌宠 HTML 的挂载节点。 */
const root = document.getElementById('root');
if (!root) throw new Error('桌宠挂载节点不存在');
createRoot(root).render(<PetWindowApp />);
