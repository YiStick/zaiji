// 验证共享 HTTP 客户端连接池复用、禁重定向、仅 HTTPS 门控与流式响应体积上限校验。
use super::{
    ClientPoolMap, MAX_CACHED_PROXY_STATES, fetch_bounded_bytes, resolve_pooled_client_for_fp,
    shared_https_no_redirect_client, shared_no_redirect_client,
};
use std::{
    io::{Read, Write},
    net::TcpListener,
    sync::OnceLock,
    thread,
    time::Duration,
};

/// 启动单次响应的本机环回 HTTP 桩服务，完全离线且不触发外部网络访问。
fn spawn_single_response(raw_response: Vec<u8>) -> (String, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let handle = thread::spawn(move || {
        if let Ok((mut stream, _)) = listener.accept() {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
            let mut req_buf = [0u8; 1024];
            let _ = stream.read(&mut req_buf);
            let _ = stream.write_all(&raw_response);
            let _ = stream.flush();
        }
    });
    (format!("http://127.0.0.1:{}/test", addr.port()), handle)
}

#[test]
fn shared_clients_reuse_singleton_pool_and_https_client_blocks_plain_http() {
    let https_a = shared_https_no_redirect_client().unwrap();
    let https_b = shared_https_no_redirect_client().unwrap();
    assert!(std::ptr::eq(https_a, https_b));

    let any_a = shared_no_redirect_client().unwrap();
    let any_b = shared_no_redirect_client().unwrap();
    assert!(std::ptr::eq(any_a, any_b));

    // 仅允许 HTTPS 的客户端必须拒绝明文 http:// 地址。
    let err = tauri::async_runtime::block_on(fetch_bounded_bytes(
        https_a,
        "http://127.0.0.1:1/plain",
        Duration::from_secs(2),
        1024,
        "公告",
    ))
    .unwrap_err();
    assert!(err.contains("获取公告失败"));
}

#[test]
fn fetch_bounded_bytes_reads_exact_body_and_blocks_non_2xx_and_redirects() {
    let client = shared_no_redirect_client().unwrap();

    // 正常 200 响应在体积限制内应完整返回字节。
    let (ok_url, h1) =
        spawn_single_response(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nhello".to_vec());
    let body = tauri::async_runtime::block_on(fetch_bounded_bytes(
        client,
        &ok_url,
        Duration::from_secs(3),
        5,
        "测试资源",
    ))
    .unwrap();
    h1.join().unwrap();
    assert_eq!(body, b"hello");

    // 302 重定向不得自动跟随，应直接按非 2xx 状态码拦截。
    let (redir_url, h2) = spawn_single_response(
        b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:9/other\r\nContent-Length: 0\r\n\r\n"
            .to_vec(),
    );
    let redir_err = tauri::async_runtime::block_on(fetch_bounded_bytes(
        client,
        &redir_url,
        Duration::from_secs(3),
        1024,
        "头像",
    ))
    .unwrap_err();
    h2.join().unwrap();
    assert!(redir_err.contains("头像返回 HTTP 302"));

    // 404 状态码同样按错误返回。
    let (not_found_url, h3) =
        spawn_single_response(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".to_vec());
    let nf_err = tauri::async_runtime::block_on(fetch_bounded_bytes(
        client,
        &not_found_url,
        Duration::from_secs(3),
        1024,
        "图鉴",
    ))
    .unwrap_err();
    h3.join().unwrap();
    assert!(nf_err.contains("图鉴返回 HTTP 404"));
}

#[test]
fn fetch_bounded_bytes_enforces_content_length_and_streaming_size_limits() {
    let client = shared_no_redirect_client().unwrap();

    // 1) Content-Length 声明超出上限时直接拒绝。
    let (header_limit_url, h1) =
        spawn_single_response(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n0123456789".to_vec());
    let err_header = tauri::async_runtime::block_on(fetch_bounded_bytes(
        client,
        &header_limit_url,
        Duration::from_secs(3),
        16,
        "清单",
    ))
    .unwrap_err();
    let _ = h1.join();
    assert!(err_header.contains("清单超出响应大小限制"));

    // 2) 分块传输无 Content-Length 但累计分片超出上限时在流式读取阶段截断报错。
    let chunked = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n\
                    4\r\nabcd\r\n\
                    5\r\nefghi\r\n\
                    0\r\n\r\n"
        .to_vec();
    let (stream_limit_url, h2) = spawn_single_response(chunked);
    let err_stream = tauri::async_runtime::block_on(fetch_bounded_bytes(
        client,
        &stream_limit_url,
        Duration::from_secs(3),
        6,
        "流式载荷",
    ))
    .unwrap_err();
    let _ = h2.join();
    assert!(err_stream.contains("流式载荷响应超出大小限制"));
}

#[test]
fn pooled_client_isolates_proxy_fingerprints_and_fails_closed_at_capacity() {
    static ISOLATED_POOL: OnceLock<ClientPoolMap> = OnceLock::new();
    let c0 = resolve_pooled_client_for_fp(&ISOLATED_POOL, true, "fp-0".into()).unwrap();
    let c0_again = resolve_pooled_client_for_fp(&ISOLATED_POOL, true, "fp-0".into()).unwrap();
    let c1 = resolve_pooled_client_for_fp(&ISOLATED_POOL, true, "fp-1".into()).unwrap();
    assert!(std::ptr::eq(c0, c0_again));
    assert!(!std::ptr::eq(c0, c1));

    for idx in 2..MAX_CACHED_PROXY_STATES {
        assert!(resolve_pooled_client_for_fp(&ISOLATED_POOL, true, format!("fp-{idx}")).is_ok());
    }
    // 满额后已有指纹继续命中，未见新指纹严格 Fail-Closed 拒绝错配旧代理连接。
    assert!(std::ptr::eq(
        c0,
        resolve_pooled_client_for_fp(&ISOLATED_POOL, true, "fp-0".into()).unwrap()
    ));
    let overflow = resolve_pooled_client_for_fp(&ISOLATED_POOL, true, "fp-overflow".into());
    assert!(overflow.is_err());
}
