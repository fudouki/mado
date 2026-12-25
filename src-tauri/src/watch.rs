use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Sender, channel};
use std::time::Duration;

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::Emitter;

enum Msg {
    Watch(Vec<PathBuf>),
    Changed(Vec<PathBuf>),
}

#[derive(Default)]
pub struct Watched(Mutex<Option<Sender<Msg>>>);

const SETTLE: Duration = Duration::from_millis(80);

#[tauri::command]
pub fn watch_files(app: tauri::AppHandle, state: tauri::State<Watched>, paths: Vec<String>) -> Result<(), String> {
    let mut sender = state.0.lock().unwrap();
    if sender.is_none() {
        if paths.is_empty() {
            return Ok(());
        }
        let emit = move |path: &Path| drop(app.emit("file-changed", path));
        *sender = Some(start(emit).map_err(|e| e.to_string())?);
    }
    let paths = paths.into_iter().map(PathBuf::from).collect();
    sender.as_ref().unwrap().send(Msg::Watch(paths)).map_err(|e| e.to_string())
}

fn start(emit: impl Fn(&Path) + Send + 'static) -> notify::Result<Sender<Msg>> {
    let (tx, rx) = channel();
    let events = tx.clone();
    let mut watcher: RecommendedWatcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Ok(event) = event
            && !matches!(event.kind, EventKind::Access(_))
        {
            let _ = events.send(Msg::Changed(event.paths));
        }
    })?;

    std::thread::spawn(move || {
        let mut watched: Vec<PathBuf> = Vec::new();
        while let Ok(first) = rx.recv() {
            if matches!(first, Msg::Changed(_)) {
                std::thread::sleep(SETTLE);
            }
            let mut changed = Vec::new();
            for msg in std::iter::once(first).chain(rx.try_iter()) {
                match msg {
                    Msg::Changed(paths) => changed.extend(paths),
                    Msg::Watch(paths) => {
                        for old in watched.iter().filter(|p| !paths.contains(p)) {
                            let _ = watcher.unwatch(old);
                        }
                        for new in paths.iter().filter(|p| !watched.contains(p)) {
                            let _ = watcher.watch(new, RecursiveMode::NonRecursive);
                        }
                        watched = paths;
                    }
                }
            }
            for path in watched.iter().filter(|p| changed.contains(p)) {
                let _ = watcher.unwatch(path);
                let _ = watcher.watch(path, RecursiveMode::NonRecursive);
                emit(path);
            }
        }
    });
    Ok(tx)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn follows_a_file_through_repeated_atomic_saves() {
        let dir = std::env::temp_dir().join(format!("mado-test-watch-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let file = dir.join("a.md");
        std::fs::write(&file, "0").unwrap();

        let (seen_tx, seen) = channel();
        let tx = start(move |p| drop(seen_tx.send(p.to_path_buf()))).unwrap();
        tx.send(Msg::Watch(vec![file.clone()])).unwrap();
        std::thread::sleep(Duration::from_millis(200));
        for i in 1..4 {
            if i == 2 {
                std::fs::write(&file, "in place").unwrap();
            } else {
                std::fs::write(dir.join("tmp"), i.to_string()).unwrap();
                std::fs::rename(dir.join("tmp"), &file).unwrap();
            }
            assert_eq!(seen.recv_timeout(Duration::from_secs(3)).as_ref(), Ok(&file), "save {i}");
            std::thread::sleep(Duration::from_millis(250));
            while seen.try_recv().is_ok() {}
        }
        std::fs::read(&file).unwrap();
        assert!(seen.recv_timeout(Duration::from_millis(400)).is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
