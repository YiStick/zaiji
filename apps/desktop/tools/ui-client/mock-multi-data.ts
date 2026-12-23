/** @file 无头浏览器门禁专用多开账号与窗口布局脱敏配置构造器（仅内存会话使用）。 */

/** 构造 3 个绑定账号与 3 个多开窗口（2 运行中 + 1 待机）布局预览配置。 */
export function createMockMultiLaunchData(): {
  readonly multiAccounts: ReadonlyArray<Record<string, unknown>>;
  readonly multiConfigJson: string;
} {
  const mainAccId = '11111111-1111-4111-8111-111111111101';
  const subAccId = '11111111-1111-4111-8111-111111111102';
  const thirdAccId = '11111111-1111-4111-8111-111111111103';
  const win1Id = '22222222-2222-4222-8222-222222222201';
  const win2Id = '22222222-2222-4222-8222-222222222202';
  const win3Id = '22222222-2222-4222-8222-222222222203';

  const multiAccounts: ReadonlyArray<Record<string, unknown>> = [
    {
      id: mainAccId,
      label: '朝月主号',
      role: { name: '朝月 · 门禁样例主号', server_id: 10017, short_id: 200123456 },
      running: true,
      window_id: win1Id,
      binding_verified: true,
      binding_logged_in: true,
      binding_closed: false,
      binding_reminded: false,
      binding_error: null,
    },
    {
      id: subAccId,
      label: '晴川副号',
      role: { name: '晴川 · 门禁样例副号', server_id: 10017, short_id: 200123457 },
      running: true,
      window_id: win2Id,
      binding_verified: true,
      binding_logged_in: true,
      binding_closed: false,
      binding_reminded: false,
      binding_error: null,
    },
    {
      id: thirdAccId,
      label: '星澜三号',
      role: { name: '星澜 · 门禁样例三号', server_id: 10017, short_id: 200123458 },
      running: false,
      window_id: null,
      binding_verified: true,
      binding_logged_in: false,
      binding_closed: false,
      binding_reminded: false,
      binding_error: null,
    },
  ];

  const multiConfig = {
    root: 'C:\\MockGame\\Onmyoji',
    profiles: [
      {
        id: win1Id,
        selected: true,
        title: '朝月主窗',
        accountId: mainAccId,
        width: 960,
        height: 540,
        x: 0,
        y: 0,
      },
      {
        id: win2Id,
        selected: true,
        title: '晴川副窗',
        accountId: subAccId,
        width: 960,
        height: 540,
        x: 960,
        y: 0,
      },
      {
        id: win3Id,
        selected: true,
        title: '星澜三窗',
        accountId: thirdAccId,
        width: 960,
        height: 540,
        x: 0,
        y: 540,
      },
    ],
  };

  return { multiAccounts, multiConfigJson: JSON.stringify(multiConfig) };
}
