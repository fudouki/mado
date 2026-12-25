mod clipboard;
mod default_app;
mod look;
#[cfg(target_os = "macos")]
mod menu;
mod pdf;
mod notes;
mod watch;

use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use tauri::{Emitter, Manager};

#[derive(Default)]
struct PendingOpens(Mutex<Vec<String>>);

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

fn replace_file(path: &str, bytes: &[u8]) -> std::io::Result<()> {
    let target = std::fs::canonicalize(path).unwrap_or_else(|_| PathBuf::from(path));
    let tmp = target.with_extension("mado-tmp");
    if target.exists() {
        std::fs::copy(&target, &tmp)?;
    }
    let done = std::fs::write(&tmp, bytes).and_then(|()| std::fs::rename(&tmp, &target));
    if done.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    done
}

#[tauri::command]
fn write_text_file(path: String, contents: String, expected: Option<String>) -> Result<(), String> {
    if let Some(expected) = expected {
        match std::fs::read(&path) {
            Ok(disk) if disk == expected.as_bytes() => {}
            Ok(_) => return Err("conflict".into()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Err("missing".into()),
            Err(e) => return Err(e.to_string()),
        }
    }
    replace_file(&path, contents.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
fn sync_menu(
    app: tauri::AppHandle,
    recent: Vec<String>,
    always_on_top: bool,
    labels: std::collections::HashMap<String, String>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let menu = menu::build(&app, &recent, always_on_top, &labels).map_err(|e| e.to_string())?;
        app.set_menu(menu).map(|_| ()).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, recent, always_on_top, labels);
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn on_tiling_wm() -> bool {
    let has = |k: &str| std::env::var_os(k).is_some();
    let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().to_lowercase();
    has("HYPRLAND_INSTANCE_SIGNATURE")
        || has("SWAYSOCK")
        || has("NIRI_SOCKET")
        || ["hyprland", "sway", "niri", "river"].iter().any(|d| desktop.contains(d))
}

#[cfg(target_os = "linux")]
fn apply_webkit_workarounds() {
    let wayland = std::env::var_os("WAYLAND_DISPLAY").is_some();
    let nvidia = std::path::Path::new("/proc/driver/nvidia").exists();
    if wayland && nvidia && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn write_binary_file(request: tauri::ipc::Request) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw bytes".into());
    };
    let path = request
        .headers()
        .get("path")
        .and_then(|v| v.to_str().ok())
        .ok_or("missing path header")?;
    replace_file(&percent_decode(path), bytes).map_err(|e| e.to_string())
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).ok();
            if let Some(b) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn take_pending_opens(state: tauri::State<PendingOpens>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
fn file_args<I: IntoIterator<Item = String>>(args: I, cwd: &Path) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| cwd.join(a).components().collect::<PathBuf>())
        .filter(|p| p.is_file())
        .map(|p| if p.components().any(|c| c == Component::ParentDir) { p.canonicalize().unwrap_or(p) } else { p })
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

fn queue_opens(app: &tauri::AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    app.state::<PendingOpens>().0.lock().unwrap().extend(paths);
    let _ = app.emit("open-files-pending", ());
}

pub fn run() {
    #[cfg(target_os = "linux")]
    apply_webkit_workarounds();

    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
        queue_opens(app, file_args(argv, Path::new(&cwd)));
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }));

    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(|app| menu::build(app, &[], false, &Default::default()))
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().0.as_str());
        });

    use tauri_plugin_window_state::StateFlags;
    let mut remembered = StateFlags::SIZE | StateFlags::MAXIMIZED | StateFlags::FULLSCREEN;
    if cfg!(target_os = "macos") {
        remembered |= StateFlags::POSITION;
    }

    builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(remembered)
                .with_filter(|label| label == "main")
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingOpens::default())
        .manage(watch::Watched::default())
        .setup(|app| {
            let cwd = std::env::current_dir().unwrap_or_default();
            queue_opens(app.handle(), file_args(std::env::args(), &cwd));
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(3)).await;
                if let Some(window) = handle.get_webview_window("main") {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.show();
                    }
                }
            });
            #[cfg(target_os = "linux")]
            if on_tiling_wm() {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_decorations(false);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            write_binary_file,
            watch::watch_files,
            clipboard::read_clipboard,
            look::save_look,
            notes::find_note,
            notes::list_notes,
            take_pending_opens,
            sync_menu,
            quit_app,
            pdf::export_pdf,
            default_app::is_default_markdown_app,
            default_app::make_default_markdown_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building mado")
        .run(|app, event| {
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = event {
                let paths: Vec<String> = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                queue_opens(app, paths);
            }
            #[cfg(not(any(target_os = "macos", target_os = "ios")))]
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mado-test-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write(path: &std::path::Path, contents: &str, expected: Option<&str>) -> Result<(), String> {
        write_text_file(path.to_str().unwrap().into(), contents.into(), expected.map(Into::into))
    }

    #[test]
    fn opens_files_relative_to_the_callers_folder() {
        let dir = temp_dir("args").canonicalize().unwrap();
        std::fs::create_dir_all(dir.join("sub")).unwrap();
        let file = dir.join("a.md");
        std::fs::write(&file, "x").unwrap();
        let full = file.to_str().unwrap().to_string();
        let open = |arg: &str| file_args(["mado".to_string(), arg.to_string()], &dir);
        assert_eq!(open("a.md"), [full.clone()]);
        assert_eq!(open("./a.md"), [full.clone()]);
        assert_eq!(open(&full), [full.clone()]);
        assert_eq!(open("sub/../a.md"), [full.clone()]);
        assert!(open("missing.md").is_empty());
        assert!(open("--flag").is_empty());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_to_overwrite_foreign_edits() {
        let dir = temp_dir("conflict");
        let file = dir.join("a.md");
        std::fs::write(&file, "theirs").unwrap();
        assert_eq!(write(&file, "mine", Some("old")), Err("conflict".into()));
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "theirs");
        assert_eq!(write(&file, "mine", Some("theirs")), Ok(()));
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "mine");
        assert_eq!(write(&dir.join("gone.md"), "x", Some("old")), Err("missing".into()));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1, "no temp files left");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn keeps_symlinks_and_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("meta");
        let (file, link) = (dir.join("real.md"), dir.join("link.md"));
        std::fs::write(&file, "one").unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
        std::os::unix::fs::symlink(&file, &link).unwrap();
        write(&link, "two", None).unwrap();
        assert!(std::fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "two");
        assert_eq!(std::fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
