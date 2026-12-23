// 精确定位 ppg3d/client 的两个数字属性，仅替换原始字符串中的数值，保留注释和其他配置。
use super::LaunchSize;
use quick_xml::{
    Reader,
    events::{BytesStart, Event},
};
use std::{borrow::Cow, ops::Range};

// 启动配置不需要任意深度，拒绝未知结构，避免递归层次异常。
const MAX_XML_DEPTH: usize = 64;

/// xml 为完整 UTF-8 原文，tag 必须直接借用 xml；返回宽高的两个原始字节区间。
fn ranges(xml: &str, tag: &BytesStart<'_>) -> Option<[Range<usize>; 2]> {
    // found 区分未找到、重复属性和真正的数字值；属性顺序可不同。
    let mut found = [None, None];
    // attribute 是当前原始属性，index 只映射宽高两个允许编辑的位置。
    for attribute in tag.attributes() {
        let attribute = attribute.ok()?;
        let index = match attribute.key.as_ref() {
            "WindowClientWidth" => 0,
            "WindowClientHeight" => 1,
            _ => continue,
        };
        // value 必须借用原文中的连续数字，不能替换解析器重新生成的转义值。
        let Cow::Borrowed(value) = attribute.value else {
            return None;
        };
        if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        value.parse::<u32>().ok().filter(|value| *value > 0)?;
        // start、end 必须确实位于当前原文；无 unsafe 指针运算，不接受重新分配的属性值。
        let start = value.as_ptr().addr().checked_sub(xml.as_ptr().addr())?;
        let end = start.checked_add(value.len())?;
        if xml.get(start..end) != Some(value) || found[index].is_some() {
            return None;
        }
        found[index] = Some(start..end);
    }
    let [width, height] = found;
    Some([width?, height?])
}

/// 原文必须具有唯一根和唯一直属 client，完整解析成功才替换；未知结构返回 None。
pub(super) fn rewrite(xml: &str, size: LaunchSize) -> Option<String> {
    // reader 仅解析 UTF-8；depth、roots、client 约束版本形态，避免误改其他模块的同名字段。
    let mut reader = Reader::from_str(xml);
    let mut depth = 0usize;
    let mut roots = 0;
    let mut client = None;
    loop {
        // event 的 Empty 类型直接表达自闭合，不依赖可能排除 BOM 的流偏移。
        let event = reader.read_event().ok()?;
        let empty = matches!(&event, Event::Empty(_));
        match event {
            Event::Start(tag) | Event::Empty(tag) => {
                if depth == 0 {
                    if tag.name().as_ref() != "ppg3d" || roots != 0 {
                        return None;
                    }
                    roots += 1;
                }
                if depth == 1 && tag.name().as_ref() == "client" {
                    if client.is_some() {
                        return None;
                    }
                    client = Some(ranges(xml, &tag)?);
                }
                if !empty {
                    depth = depth.checked_add(1)?;
                }
                if depth > MAX_XML_DEPTH {
                    return None;
                }
            }
            Event::End(_) => depth = depth.checked_sub(1)?,
            Event::DocType(_) => return None,
            Event::Decl(declaration) => {
                if let Some(encoding) = declaration.encoding()
                    && !encoding.ok()?.eq_ignore_ascii_case("utf-8")
                {
                    return None;
                }
            }
            Event::Text(text) if depth == 0 => {
                if !text
                    .as_ref()
                    .trim_start_matches('\u{feff}')
                    .trim()
                    .is_empty()
                {
                    return None;
                }
            }
            Event::Eof => break,
            _ => {}
        }
    }
    if depth != 0 || roots != 1 {
        return None;
    }
    let [width, height] = client?;
    // edits 反向替换，不因第一个数字的位数改变第二个区间；updated 保留全部其他字节。
    let mut edits = [
        (width, size.width.to_string()),
        (height, size.height.to_string()),
    ];
    edits.sort_by_key(|edit| std::cmp::Reverse(edit.0.start));
    let mut updated = xml.to_owned();
    for (range, value) in edits {
        updated.replace_range(range, &value);
    }
    Some(updated)
}
