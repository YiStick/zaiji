// 验证北京时间周三检查窗口边界，不读取真实系统时钟以外的外部状态。
use super::{CHECK_START, SECONDS_PER_DAY, SECONDS_PER_HOUR, UpdateWeek};
use std::time::{Duration, UNIX_EPOCH};

#[test]
fn update_check_opens_at_beijing_wednesday_seven_until_midnight() {
    // 北京时间 2026-11-18 周三 07:00 对应 UTC 周二 23:00。
    let start = UNIX_EPOCH + Duration::from_secs(1_794_956_400);
    // midnight 为北京周四零点，tick 用于核对相邻时刻是否分到同一天。
    let midnight = start + Duration::from_secs(SECONDS_PER_DAY - CHECK_START);
    let day = Duration::from_secs(SECONDS_PER_DAY);
    let tick = Duration::from_millis(1);
    let week = UpdateWeek::at(start).unwrap();
    assert_eq!(UpdateWeek::at(start - tick), None);
    assert_eq!(
        UpdateWeek::at(start + Duration::from_secs(2 * SECONDS_PER_HOUR)),
        Some(week)
    );
    assert_eq!(UpdateWeek::at(midnight - tick), Some(week));
    assert_eq!(UpdateWeek::at(midnight), None);
    for elapsed_days in 1..7 {
        assert_eq!(UpdateWeek::at(start + day * elapsed_days), None);
    }
    assert_ne!(UpdateWeek::at(start + day * 7).unwrap(), week);
}
