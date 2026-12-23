/** @file 主程序名称变更的配置回归，同时保护既有用户数据所依赖的应用标识。 */
import { expect, it } from 'vitest';
import appConfig from '../src-tauri/tauri.conf.json';

it('对外交付英文主程序 Zaiji.exe 与正式应用标识，同时保留中文产品显示名', () => {
  expect(appConfig.mainBinaryName).toBe('Zaiji');
  expect(appConfig.productName).toBe('崽记');
  expect(appConfig.identifier).toBe('com.zaiji.desktop');
});
