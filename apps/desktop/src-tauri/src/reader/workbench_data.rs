// 校验读取器工作台协议，缺失或损坏时保留未知，不把部分累计变成零。
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

// JavaScript 可以精确表示的资源数量上限，单位为资源个数或体力点数。
const MAX_SAFE_AMOUNT: u64 = 9_007_199_254_740_991;

// 完整校验通过的未领取寄养累计，不包含角色当前余额。
#[derive(Deserialize, Serialize)]
pub(super) struct FosterIncome {
    // 未领取勾玉与体力。
    jade: u64,
    energy: u64,
}

// 纸人手札单条寄养记录。
#[derive(Deserialize, Serialize)]
pub(super) struct FosterRecordEntry {
    // 好友标识与可选昵称/等级（缓存未命中时为 None）。
    uid: String,
    name: Option<String>,
    level: Option<u64>,
    // 寄养时间戳（Unix 秒）与可选结界卡信息。
    timestamp: u64,
    card_item_id: Option<u64>,
    card_name: Option<String>,
    card_star: Option<u64>,
    // 单笔寄养结算收益（仅我的寄养记录提供）。
    #[serde(skip_serializing_if = "Option::is_none")]
    jade: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    energy: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    exp: Option<u64>,
}

// 纸人手札寄养记录集合（我的寄养记录与好友寄养记录）。
#[derive(Deserialize, Serialize)]
pub(super) struct FosterRecords {
    my_records: Vec<FosterRecordEntry>,
    friend_records: Vec<FosterRecordEntry>,
}

// 游戏公共固定时间日历，资格筛选仍以游戏界面为准。
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct CalendarActivity {
    // 公共编号、名称和已经确认或明确未知的展示分组。
    id: String,
    title: String,
    category: String,
    // 北京时间自然日与时刻，缺失任何一项则整组不可用。
    start: String,
    end: String,
    start_time: String,
    end_time: String,
}

// value 是不可信的跨语言输入，只有完整的非负安全整数对才能成为累计。
pub(super) fn foster_income(value: &serde_json::Value) -> Option<FosterIncome> {
    // income 为反序列化后的完整累计，布尔、小数和负数已经由类型拒绝。
    let income: FosterIncome = serde_json::from_value(value.clone()).ok()?;
    (income.jade <= MAX_SAFE_AMOUNT && income.energy <= MAX_SAFE_AMOUNT).then_some(income)
}

// 校验单条寄养记录的标识与安全整数边界。
fn valid_foster_entry(entry: &FosterRecordEntry) -> bool {
    let safe_opt = |opt: Option<u64>| opt.is_none_or(|v| v <= MAX_SAFE_AMOUNT);
    !entry.uid.trim().is_empty()
        && entry.timestamp > 0
        && entry.timestamp <= MAX_SAFE_AMOUNT
        && safe_opt(entry.level)
        && safe_opt(entry.card_item_id)
        && safe_opt(entry.card_star)
        && safe_opt(entry.jade)
        && safe_opt(entry.energy)
        && safe_opt(entry.exp)
}

// value 为纸人手札寄养记录对象；任一条目损坏时整组回退为 None 并记分类错误。
pub(super) fn foster_records(value: &serde_json::Value) -> Option<FosterRecords> {
    let parsed: FosterRecords = serde_json::from_value(value.clone()).ok()?;
    let valid = parsed.my_records.iter().all(valid_foster_entry)
        && parsed.friend_records.iter().all(valid_foster_entry);
    valid.then_some(parsed)
}

// value 是活动数组；任何条目损坏或编号重复时不能输出看似完整的部分日历。
pub(super) fn activity_calendar(value: &serde_json::Value) -> Option<Vec<CalendarActivity>> {
    // rows 保留真正空数组；ids 只核对当前结果内的唯一性。
    let rows: Vec<CalendarActivity> = serde_json::from_value(value.clone()).ok()?;
    let mut ids = HashSet::new();
    for row in &rows {
        if row.id.trim().is_empty()
            || row.title.trim().is_empty()
            || !ids.insert(row.id.clone())
            || !matches!(
                row.category.as_str(),
                "版本活动" | "外观上架" | "精彩活动" | "活动总览"
            )
            || !valid_date(&row.start)
            || !valid_date(&row.end)
            || !valid_time(&row.start_time)
            || !valid_time(&row.end_time)
            || (&row.start, &row.start_time) > (&row.end, &row.end_time)
        {
            return None;
        }
    }
    Some(rows)
}

// value 是 YYYY-MM-DD，按公历验证闰年和实际月长，拒绝自动进位。
fn valid_date(value: &str) -> bool {
    // parts 是三个严格定长的数字段，year/month/day 在解析成功后使用。
    let parts: Vec<&str> = value.split('-').collect();
    if parts.len() != 3
        || parts[0].len() != 4
        || parts[1].len() != 2
        || parts[2].len() != 2
        || !parts
            .iter()
            .all(|part| part.bytes().all(|byte| byte.is_ascii_digit()))
    {
        return false;
    }
    let Ok(year) = parts[0].parse::<u32>() else {
        return false;
    };
    let Ok(month) = parts[1].parse::<u32>() else {
        return false;
    };
    let Ok(day) = parts[2].parse::<u32>() else {
        return false;
    };
    if year == 0 || !(1..=12).contains(&month) {
        return false;
    }
    // leap 与 length 仅用于固定日期合法性，不推断活动开服资格。
    let leap = year.is_multiple_of(400) || (year.is_multiple_of(4) && !year.is_multiple_of(100));
    let length = match month {
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    (1..=length).contains(&day)
}

// value 是 HH:mm，不接受二十四点、秒数或不完整字段。
fn valid_time(value: &str) -> bool {
    // bytes 严格校验 ASCII 定长格式，避免按未知 Unicode 边界切片。
    let bytes = value.as_bytes();
    bytes.len() == 5
        && bytes[2] == b':'
        && [0, 1, 3, 4]
            .iter()
            .all(|index| bytes[*index].is_ascii_digit())
        && (bytes[0] - b'0') * 10 + bytes[1] - b'0' < 24
        && (bytes[3] - b'0') * 10 + bytes[4] - b'0' < 60
}
