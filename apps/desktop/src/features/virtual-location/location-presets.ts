/** @file 虚拟定位的预设城市与结果文案；坐标为十进制度数，纬度在前。 */

/** 一个可选预设位置。 */
interface LocationPreset {
  /** 城市名称，同时作为下拉选项的值。 */
  readonly name: string;
  /** 纬度，十进制度数。 */
  readonly lat: number;
  /** 经度，十进制度数。 */
  readonly lng: number;
}

/**
 * 常用城市地标（WGS84），按玩家集中、线下联动和 LBS 活动较热的城市挑选：
 * 上海、杭州（网易所在地）、北京、广州、深圳、成都、武汉、南京、重庆。
 * 热度来自公开讨论的大致判断，没有官方统计；坐标取地标附近，需要时可在地图上微调。
 */
export const locationPresets: readonly LocationPreset[] = [
  { name: '上海·人民广场', lat: 31.2304, lng: 121.4737 },
  { name: '上海·五角场', lat: 31.3017, lng: 121.5149 },
  { name: '杭州·武林广场', lat: 30.2741, lng: 120.1551 },
  { name: '北京·三里屯', lat: 39.9334, lng: 116.4547 },
  { name: '广州·天河城', lat: 23.1325, lng: 113.327 },
  { name: '深圳·福田中心', lat: 22.5333, lng: 114.055 },
  { name: '成都·春熙路', lat: 30.657, lng: 104.0817 },
  { name: '武汉·江汉路', lat: 30.5826, lng: 114.2862 },
  { name: '南京·新街口', lat: 32.0415, lng: 118.7845 },
  { name: '重庆·解放碑', lat: 29.5568, lng: 106.5775 },
];

/** 状态的展示语气，决定徽标颜色。 */
export type MessageTone = 'good' | 'warn' | 'bad';

/** 脚本状态对应的中文提示，覆盖原生层和游戏内脚本的全部返回值。 */
const locationMessages: Readonly<Record<string, { tone: MessageTone; text: string }>> = {
  ok: { tone: 'good', text: '操作成功。' },
  busy: { tone: 'warn', text: '游戏正在获取定位，请稍后再试。' },
  'scheduler-unavailable': {
    tone: 'warn',
    text: '当前客户端引擎主线程调度接口待适配，为保护游戏安全已暂停写入。',
  },
  'no-record': {
    tone: 'warn',
    text: '没有可还原的记录：该窗口还没有应用过虚拟定位。',
  },
  'not-ready': { tone: 'warn', text: '游戏尚未进入角色，请登录后再试。' },
  'character-changed': {
    tone: 'bad',
    text: '该窗口已切换过角色，请重启游戏窗口后再使用虚拟定位。',
  },
  unsupported: { tone: 'bad', text: '当前游戏版本不受支持，缺少定位相关模块。' },
  'unsupported-format': { tone: 'bad', text: '游戏内定位格式与预期不符，已拒绝写入。' },
  'verify-failed': { tone: 'bad', text: '写入后校验不一致，已自动回滚到原定位。' },
  'bad-request': { tone: 'bad', text: '坐标无效，请检查纬度和经度。' },
  error: { tone: 'bad', text: '游戏内脚本执行出错。' },
};

/** 未登记的状态按失败处理，使用 `Object.hasOwn` 阻断原型键穿透并保留原始状态码便于排查。 */
export function describeStatus(status: string): { tone: MessageTone; text: string } {
  return Object.hasOwn(locationMessages, status)
    ? locationMessages[status]
    : { tone: 'bad', text: `未知状态：${status}` };
}
