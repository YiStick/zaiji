/** @file 将十三件真实反例组合成无玩家身份的完整快照，用于正式入口与页面回归。 */
import type { AccountSnapshot } from '../src/shared/types/account-types';
import { defaultSoulScoringConfig } from '../src/features/soul-discard/model/scoring-config';
import one from './fixtures/soul-retention/cases-01.json';
import three from './fixtures/soul-retention/cases-03.json';
import five from './fixtures/soul-retention/cases-05.json';
import seven from './fixtures/soul-retention/cases-07.json';
import nine from './fixtures/soul-retention/cases-09.json';
import eleven from './fixtures/soul-retention/cases-11.json';
import thirteen from './fixtures/soul-retention/cases-13.json';

/** 当前用户实际保存的保留线，仅供匿名回归，不写入用户设置。 */
export const retentionTestConfig = {
  ...defaultSoulScoringConfig(),
  singleKeep: 5,
  pairKeep: 6,
  multiKeep: 7,
};

/** 创建独立匿名快照，修改测试不会污染别的案例。@returns 十三件真实结构的满级御魂。 */
export function retentionSnapshot(): AccountSnapshot {
  return {
    name: '保留规则验收角色',
    short_id: 'retention-test',
    server_id: '1',
    captured_at: '2026-11-08T06:45:36Z',
    souls: structuredClone([...one, ...three, ...five, ...seven, ...nine, ...eleven, ...thirteen]),
    team_presets: { groups: [], teams: [], equipmentError: null },
  };
}
