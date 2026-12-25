use std::collections::HashMap;

use tauri::menu::{
    AboutMetadata, CheckMenuItemBuilder, Menu, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder,
};
use tauri::{AppHandle, Runtime};

pub struct Labels<'a>(pub &'a HashMap<String, String>);

impl Labels<'_> {
    fn get<'b>(&'b self, key: &str, fallback: &'b str) -> &'b str {
        self.0.get(key).map(String::as_str).unwrap_or(fallback)
    }
}

fn item<R: Runtime>(app: &AppHandle<R>, id: &str, text: &str, accel: Option<&str>) -> tauri::Result<MenuItem<R>> {
    let mut b = MenuItemBuilder::with_id(id, text);
    if let Some(a) = accel {
        b = b.accelerator(a);
    }
    b.build(app)
}

fn recent_submenu<R: Runtime>(app: &AppHandle<R>, recent: &[String], l: &Labels) -> tauri::Result<Submenu<R>> {
    let mut b = SubmenuBuilder::new(app, l.get("openRecent", "Open Recent"));
    if recent.is_empty() {
        b = b.item(
            &MenuItemBuilder::with_id("file:recent-empty", l.get("noRecent", "No Recent Files"))
                .enabled(false)
                .build(app)?,
        );
    } else {
        for path in recent {
            let name = std::path::Path::new(path)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| path.clone());
            b = b.item(&item(app, &format!("file:recent:{path}"), &name, None)?);
        }
        b = b.separator().item(&item(app, "file:recent-clear", l.get("clearRecent", "Clear Menu"), None)?);
    }
    b.build()
}

fn export_submenu<R: Runtime>(app: &AppHandle<R>, l: &Labels) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, l.get("export", "Export"))
        .item(&item(app, "file:export:pdf", "PDF…", Some("CmdOrCtrl+Shift+P"))?)
        .item(&item(app, "file:export:html", "HTML…", None)?)
        .item(&item(app, "file:export:docx", "Word (.docx)…", None)?)
        .separator()
        .item(&item(app, "file:export:html-plain", "HTML (no CSS)…", None)?)
        .item(&item(app, "file:export:md", "Markdown…", None)?)
        .item(&item(app, "file:export:txt", "Plain Text (.txt)…", None)?)
        .separator()
        .item(
            &SubmenuBuilder::new(app, l.get("otherFormats", "Other Formats"))
                .item(&item(app, "file:export:epub", "EPUB…", None)?)
                .item(&item(app, "file:export:latex", "LaTeX…", None)?)
                .item(&item(app, "file:export:rst", "reStructuredText…", None)?)
                .item(&item(app, "file:export:asciidoc", "AsciiDoc…", None)?)
                .item(&item(app, "file:export:rtf", "RTF…", None)?)
                .item(&item(app, "file:export:mediawiki", "MediaWiki…", None)?)
                .item(&item(app, "file:export:textile", "Textile…", None)?)
                .item(&item(app, "file:export:djot", "Djot…", None)?)
                .item(&item(app, "file:export:opml", "OPML…", None)?)
                .build()?,
        )
        .build()
}

pub fn build<R: Runtime>(
    app: &AppHandle<R>,
    recent: &[String],
    always_on_top: bool,
    labels: &HashMap<String, String>,
) -> tauri::Result<Menu<R>> {
    let l = Labels(labels);
    let about = AboutMetadata {
        name: Some("mado".into()),
        comments: Some("A calm Markdown reader and editor.".into()),
        ..Default::default()
    };

    let app_menu = SubmenuBuilder::new(app, "mado")
        .item(&PredefinedMenuItem::about(app, Some(l.get("about", "About mado")), Some(about))?)
        .separator()
        .item(&PredefinedMenuItem::services(app, Some(l.get("services", "Services")))?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some(l.get("hide", "Hide mado")))?)
        .item(&PredefinedMenuItem::hide_others(app, Some(l.get("hideOthers", "Hide Others")))?)
        .item(&PredefinedMenuItem::show_all(app, Some(l.get("showAll", "Show All")))?)
        .separator()
        .item(&item(app, "app:quit", l.get("quit", "Quit mado"), Some("CmdOrCtrl+Q"))?)
        .build()?;

    let file = SubmenuBuilder::new(app, l.get("file", "File"))
        .item(&item(app, "file:new", l.get("new", "New"), Some("CmdOrCtrl+N"))?)
        .item(&item(app, "file:new-clipboard", l.get("newFromClipboard", "New from Clipboard"), Some("CmdOrCtrl+Shift+N"))?)
        .item(&item(app, "file:open", l.get("open", "Open…"), Some("CmdOrCtrl+O"))?)
        .item(&recent_submenu(app, recent, &l)?)
        .separator()
        .item(&item(app, "file:save", l.get("save", "Save"), Some("CmdOrCtrl+S"))?)
        .item(&item(app, "file:save-as", l.get("saveAs", "Save As…"), Some("CmdOrCtrl+Shift+S"))?)
        .separator()
        .item(&export_submenu(app, &l)?)
        .item(&item(app, "file:export-again", l.get("exportAgain", "Export Again"), Some("CmdOrCtrl+Alt+E"))?)
        .item(&item(app, "file:copy-markdown", l.get("copyMarkdown", "Copy as Markdown"), None)?)
        .separator()
        .item(&item(app, "file:close-tab", l.get("closeTab", "Close Tab"), Some("CmdOrCtrl+W"))?)
        .build()?;

    let edit = SubmenuBuilder::new(app, l.get("edit", "Edit"))
        .item(&PredefinedMenuItem::undo(app, Some(l.get("undo", "Undo")))?)
        .item(&PredefinedMenuItem::redo(app, Some(l.get("redo", "Redo")))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some(l.get("cut", "Cut")))?)
        .item(&PredefinedMenuItem::copy(app, Some(l.get("copy", "Copy")))?)
        .item(&PredefinedMenuItem::paste(app, Some(l.get("paste", "Paste")))?)
        .item(&PredefinedMenuItem::select_all(app, Some(l.get("selectAll", "Select All")))?)
        .separator()
        .item(&item(app, "edit:find", l.get("find", "Find…"), Some("CmdOrCtrl+F"))?)
        .build()?;

    let view = SubmenuBuilder::new(app, l.get("view", "View"))
        .item(&item(app, "view:back", l.get("back", "Back"), Some("Alt+Cmd+Left"))?)
        .item(&item(app, "view:forward", l.get("forward", "Forward"), Some("Alt+Cmd+Right"))?)
        .separator()
        .item(&item(app, "view:preview", l.get("preview", "Preview"), Some("CmdOrCtrl+1"))?)
        .item(&item(app, "view:edit", l.get("editMode", "Edit (WYSIWYG)"), Some("CmdOrCtrl+2"))?)
        .item(&item(app, "view:source", l.get("source", "Source"), Some("CmdOrCtrl+3"))?)
        .item(&item(app, "view:split", l.get("split", "Split"), Some("CmdOrCtrl+4"))?)
        .item(&item(app, "view:present", l.get("present", "Present"), Some("CmdOrCtrl+5"))?)
        .separator()
        .item(&item(app, "view:toggle-sidebar", l.get("toggleSidebar", "Toggle Sidebar"), Some("Ctrl+Cmd+S"))?)
        .separator()
        .item(&item(app, "view:actual-size", l.get("actualSize", "Actual Size"), Some("CmdOrCtrl+0"))?)
        .item(&item(app, "view:zoom-in", l.get("zoomIn", "Zoom In"), Some("CmdOrCtrl+="))?)
        .item(&item(app, "view:zoom-out", l.get("zoomOut", "Zoom Out"), Some("CmdOrCtrl+-"))?)
        .separator()
        .item(
            &CheckMenuItemBuilder::with_id("view:always-on-top", l.get("alwaysOnTop", "Always On Top"))
                .checked(always_on_top)
                .build(app)?,
        )
        .build()?;

    let window = SubmenuBuilder::new(app, l.get("window", "Window"))
        .item(&PredefinedMenuItem::minimize(app, Some(l.get("minimize", "Minimize")))?)
        .item(&PredefinedMenuItem::maximize(app, Some(l.get("zoom", "Zoom")))?)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, Some(l.get("fullscreen", "Toggle Full Screen")))?)
        .build()?;

    Menu::with_items(app, &[&app_menu, &file, &edit, &view, &window])
}
