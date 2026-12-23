/** @file 独立逢魔答题悬浮窗入口（零 Three.js / 零主窗冗余 CSS）：按需锁定样式层叠并同步主窗双轴外观。 */
import '@zaiji/ui/styles/fonts-onmyoji.css';
import '@zaiji/ui/styles/tokens-foundation.css';
import '@zaiji/ui/styles/base-reset.css';
import '@zaiji/ui/styles/skins.css';
import '@zaiji/ui/styles/primitives-controls.css';
import '@zaiji/ui/styles/primitives-inputs.css';
import './shared/styles/scrollbars.css';
import { createRoot } from 'react-dom/client';
import { PetFengmoPopup } from './features/fengmo/components/PetFengmoPopup';
import { useTheme } from './features/settings/useTheme';
import { installGlobalErrorHandlers } from './shared/logging/client-logger';
import { syncAppearanceFromStorage, useAppearanceStore } from './shared/stores/appearance-store';

syncAppearanceFromStorage();
installGlobalErrorHandlers();

/**
 * 悬浮查题根壳：实时同步本机 2.0 双轴外观与旧版主题兼容属性。
 * @returns 带双轴主题属性的透明悬浮窗外壳。
 */
function PetFengmoApp() {
  const { theme } = useTheme();
  useAppearanceStore();
  return (
    <div className="app-shell pet-fengmo-shell" data-theme={theme}>
      <PetFengmoPopup />
    </div>
  );
}

/** root 为独立逢魔悬浮窗的挂载节点。 */
const root = document.getElementById('root');
if (!root) throw new Error('逢魔答题悬浮窗挂载节点不存在');
createRoot(root).render(<PetFengmoApp />);
