#[tauri::command]
pub fn read_clipboard() -> Option<String> {
    text()
}

#[cfg(target_os = "macos")]
fn text() -> Option<String> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
    let board = NSPasteboard::generalPasteboard();
    board.stringForType(unsafe { NSPasteboardTypeString }).map(|s| s.to_string())
}

#[cfg(target_os = "linux")]
fn text() -> Option<String> {
    gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).wait_for_text().map(|s| s.to_string())
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn text() -> Option<String> {
    None
}
