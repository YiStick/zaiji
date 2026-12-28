//! `@zaiji/asset-extractor` 独立只读静态资源包解包内核公共库入口。

pub mod json;
pub mod npk_index;
mod npk_path_guard;
pub mod sha256;

#[cfg(test)]
mod npk_index_tests;
#[cfg(test)]
mod npk_path_guard_tests;

pub use json::escape_json_str;
pub use npk_index::{
    diff_index_entries, parse_npk_index_bytes, scan_package_file_readonly, IndexDiffReport,
    NpkIndexEntry, MAX_ENTRY_HASH_BYTES, MAX_INDEX_TABLE_BYTES, NXPK_MAGIC,
};
pub use sha256::sha256_hex;
