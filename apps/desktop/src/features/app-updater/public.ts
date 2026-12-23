/** @file 应用增量更新跨功能公开入口（仅暴露给应用外壳与帮助页面使用）。 */
export { AppUpdateCard } from './components/AppUpdateCard';
export {
  checkForAppUpdate,
  startStartupUpdateCheck,
  useAppUpdateStore,
} from './store/app-update-store';
export type { AppUpdateCheckResult, AppUpdateConfig } from './model/update-types';
