// 账号备注采用角色名称与区服中文名称；区服映射由宿主经 runtime::init_server_catalog 注入。

// 不为未知区服猜名称，也不把内部编号当作面向玩家的名称。
pub fn label(name: &str, server_id: u64, old_server_id: Option<u64>) -> String {
    let server = crate::runtime::server_name(server_id, old_server_id).unwrap_or("区服待识别");
    format!("{name}-{server}").chars().take(40).collect()
}
