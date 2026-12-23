//! `@zaiji/asset-extractor` 独立只读静态资源包解包内核公共库入口。

pub mod npk_index;
pub mod sha256;

#[cfg(test)]
mod npk_index_tests;

pub use npk_index::{
    diff_index_entries, parse_npk_index_bytes, scan_package_file_readonly, IndexDiffReport,
    NpkIndexEntry, NXPK_MAGIC,
};
pub use sha256::sha256_hex;
