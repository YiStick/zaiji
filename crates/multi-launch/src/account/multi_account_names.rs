//! 账号备注采用角色名称与区服中文名称；区服映射由宿主经 `runtime::init_server_catalog` 注入。

/// 生成 1~40 个有效非控制字符的默认账号备注；不为未知区服猜名称，也不把内部编号当作面向玩家的名称。
pub fn label(name: &str, server_id: u64, old_server_id: Option<u64>) -> String {
    let clean_name: String = name.chars().filter(|ch| !ch.is_control()).collect();
    let clean_name = clean_name.trim();
    let clean_name = if clean_name.is_empty() {
        "角色"
    } else {
        clean_name
    };
    let server = crate::runtime::server_name(server_id, old_server_id).unwrap_or("区服待识别");
    format!("{clean_name}-{server}").chars().take(40).collect()
}
