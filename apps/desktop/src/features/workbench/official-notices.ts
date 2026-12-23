/** @file 跨功能公开入口：仅向虚拟定位等模块暴露周三官网公告订阅与同步能力，不引入工作台页面或日历重组件。 */
export type { OfficialLbsEvent, OfficialNotice } from './model/official-notice';
export {
  OFFICIAL_NOTICE_CHECK_TIME,
  type OfficialNoticeState,
  type OfficialNoticeStore,
} from './services/official-notice-store';
export { canFetchOfficialNotices, officialNoticeStore } from './services/official-notice-sync';
