// 读取结果结构校验辅助：局部数据域（expected_scopes）双向一致性核验与非空损坏分类错误登记。
use crate::reader::live_reader::ALLOWED_READ_SCOPES;
use std::collections::HashSet;

// 核验结果文件返回的数据域集合与本次请求的 `expected_scopes` 是否严格一致。
pub(super) fn verify_result_scopes(
    actual: Option<&serde_json::Value>,
    expected: Option<&[String]>,
) -> Result<(), String> {
    let actual_set: Option<HashSet<&str>> = match actual {
        None | Some(serde_json::Value::Null) => None,
        Some(serde_json::Value::Array(items)) if !items.is_empty() => {
            let mut set = HashSet::with_capacity(items.len());
            for item in items {
                let Some(s) = item.as_str().map(str::trim) else {
                    return Err("读取结果数据域标记格式无效，请重试。".into());
                };
                if !ALLOWED_READ_SCOPES.contains(&s) {
                    return Err("读取结果包含未知数据域标记，请重试。".into());
                }
                set.insert(s);
            }
            (set.len() < ALLOWED_READ_SCOPES.len()).then_some(set)
        }
        _ => return Err("读取结果数据域标记格式无效，请重试。".into()),
    };
    let expected_set: Option<HashSet<&str>> = expected.and_then(|list| {
        let set: HashSet<&str> = list.iter().map(|s| s.trim()).collect();
        (!set.is_empty() && set.len() < ALLOWED_READ_SCOPES.len()).then_some(set)
    });
    match (expected_set, actual_set) {
        (None, None) => Ok(()),
        (None, Some(_)) => Err("全量读取收到局部数据域结果，请重试。".into()),
        (Some(exp), Some(act)) if exp == act => Ok(()),
        (Some(_), _) => Err("读取结果数据域与请求不一致，请重试。".into()),
    }
}

// 校验队伍预设对象结构（顶层为对象且 teams/groups 若存在均为对象数组）。
pub(super) fn parse_team_presets(value: Option<&serde_json::Value>) -> Option<serde_json::Value> {
    let obj = value?.as_object()?;
    let valid_sub = |key: &str| match obj.get(key) {
        None | Some(serde_json::Value::Null) => true,
        Some(v) => v
            .as_array()
            .is_some_and(|arr| arr.iter().all(|x| x.is_object())),
    };
    (valid_sub("teams") && valid_sub("groups")).then(|| serde_json::Value::Object(obj.clone()))
}

// 提取并归一化错误字典，保证输出的所有错误值均为非空字符串（与前端快照校验器同构）。
pub(super) fn extract_normalized_errors(
    data: &serde_json::Value,
) -> Result<serde_json::Map<String, serde_json::Value>, String> {
    let mut errors = serde_json::Map::new();
    if let Some(raw_errs) = data.get("errors").and_then(|v| v.as_object()) {
        for (k, v) in raw_errs {
            if !v.is_null() {
                let msg = v
                    .as_str()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
                    .unwrap_or_else(|| format!("Invalid error detail: {v}"));
                errors.insert(k.clone(), serde_json::Value::String(msg));
            }
        }
    } else if data.get("errors").is_some_and(|v| !v.is_null()) {
        return Err("读取结果错误字典格式无效。".into());
    }
    Ok(errors)
}

// 提取元素全部为 JSON 对象的顶层分类数组。
pub(super) fn parse_object_array(
    data: &serde_json::Value,
    key: &str,
) -> Option<Vec<serde_json::Value>> {
    data.get(key)
        .and_then(|v| v.as_array())
        .filter(|arr| arr.iter().all(|item| item.is_object()))
        .cloned()
}

// value 为历史图鉴编号数组；任一编号损坏则返回未知，不输出部分收录数量。
pub(super) fn parse_collected_hero_ids(value: &serde_json::Value) -> Option<Vec<u64>> {
    // MAX_SAFE_HERO_ID 为 JavaScript 可精确表示的最大整数，单位为式神类型编号。
    const MAX_SAFE_HERO_ID: u64 = 9_007_199_254_740_991;
    value
        .as_array()?
        .iter()
        .map(|id| id.as_u64().filter(|id| *id > 0 && *id <= MAX_SAFE_HERO_ID))
        .collect()
}
