/** @file 启动页设置的显式跨功能公共入口，供应用层与设置页统一调用。 */
export {
  configuredDefaultStartupPage,
  hasConfiguredMultiLaunch,
  isStartupPageId,
  isStartupPagePreference,
  newUserDefaultStartupPage,
  readStartupPage,
  readStartupPagePreference,
  resolveAutoStartupPage,
  resolveStartupPage,
  resolveStartupPagePreference,
  startupPageOptions,
  startupPageStorageKey,
  writeStartupPage,
  writeStartupPagePreference,
} from './startup-page-store';
export type { StartupPageId, StartupPageOption, StartupPagePreference } from './startup-page-store';
export { useStartupPage } from './useStartupPage';
export type { StartupPageState } from './useStartupPage';
