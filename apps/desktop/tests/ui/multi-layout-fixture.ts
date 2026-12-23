/** @file 多显示器测试的可复用初始状态。 */
import type { vi } from 'vitest';
/** 初始化独立测试数据。@param bridge 桌面命令模拟。@returns 无返回值。 */
export function initializeLayout(bridge: { invoke: ReturnType<typeof vi.fn> }) {
  localStorage.clear();
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          selected: true,
          title: '',
          width: 640,
          height: 360,
          x: 0,
          y: 0,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          selected: true,
          title: '',
          width: 640,
          height: 360,
          x: 0,
          y: 0,
        },
      ],
    }),
  );
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(
    (command: string, args?: { id?: string; x?: number; y?: number }) => {
      if (command === 'list_layout_monitors')
        return Promise.resolve([
          {
            id: 'screen-main',
            primary: true,
            screen_left: 0,
            screen_top: 0,
            screen_width: 3840,
            screen_height: 2160,
            left: 0,
            top: 0,
            width: 3840,
            height: 2088,
          },
          {
            id: 'screen-left',
            primary: false,
            screen_left: -1920,
            screen_top: 0,
            screen_width: 1920,
            screen_height: 1080,
            left: -1920,
            top: 0,
            width: 1920,
            height: 1040,
          },
        ]);
      if (command === 'instance_status') return Promise.resolve({ pid: 123, running: true });
      if (command === 'list_instance_geometries') return Promise.resolve([]);
      if (command === 'audio_status') return Promise.resolve({ error: null });
      if (command === 'move_instance')
        return Promise.resolve({
          moved: true,
          positions: [{ id: args?.id, x: args?.x, y: args?.y }],
        });
      return Promise.resolve(command === 'arrange_instances' ? 2 : true);
    },
  );
}
