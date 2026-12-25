use std::collections::VecDeque;
use std::path::{Path, PathBuf};

const MAX_ENTRIES: usize = 50_000;
const LOOSE_DEPTH: usize = 3;
const SKIP: &[&str] = &["node_modules", "target"];

fn root_of(from: &Path) -> &Path {
    from.ancestors()
        .find(|dir| dir.join(".obsidian").is_dir() || dir.join(".git").exists())
        .unwrap_or(from)
}

fn find(from: &Path, name: &str) -> Option<PathBuf> {
    let name = name.trim_start_matches('/');
    let root = root_of(from);
    for dir in [from, root] {
        let direct = dir.join(name);
        if direct.is_file() {
            return Some(direct.canonicalize().unwrap_or(direct));
        }
    }
    let wanted: Vec<String> = name.split('/').map(str::to_lowercase).collect();
    let mut dirs = VecDeque::from([root.to_path_buf()]);
    let mut seen = 0;
    while let Some(dir) = dirs.pop_front() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            seen += 1;
            if seen > MAX_ENTRIES {
                return None;
            }
            let file_name = entry.file_name();
            let file_name = file_name.to_string_lossy();
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                if !file_name.starts_with('.') && !SKIP.contains(&file_name.as_ref()) {
                    dirs.push_back(entry.path());
                }
            } else if wanted.last().is_some_and(|w| *w == file_name.to_lowercase()) && ends_with(&entry.path(), &wanted) {
                return Some(entry.path());
            }
        }
    }
    None
}

fn ends_with(path: &Path, wanted: &[String]) -> bool {
    let parts: Vec<String> = path.iter().map(|p| p.to_string_lossy().to_lowercase()).collect();
    parts.ends_with(wanted)
}

#[derive(serde::Serialize)]
pub struct Folder {
    root: PathBuf,
    notes: Vec<PathBuf>,
}

fn list(from: &Path, home: Option<&Path>) -> Folder {
    let root = root_of(from);
    let project = root.join(".obsidian").is_dir() || root.join(".git").exists();
    let depth = if Some(root) == home { 0 } else if project { usize::MAX } else { LOOSE_DEPTH };
    let mut notes = Vec::new();
    let mut dirs = VecDeque::from([(root.to_path_buf(), 0)]);
    let mut seen = 0;
    'walk: while let Some((dir, level)) = dirs.pop_front() {
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            seen += 1;
            if seen > MAX_ENTRIES {
                break 'walk;
            }
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let Ok(kind) = entry.file_type() else { continue };
            if name.starts_with('.') {
                continue;
            }
            if kind.is_dir() {
                if level < depth && !SKIP.contains(&name.as_ref()) {
                    dirs.push_back((entry.path(), level + 1));
                }
            } else if entry.path().extension().is_some_and(|e| e.eq_ignore_ascii_case("md") || e.eq_ignore_ascii_case("markdown")) {
                notes.push(entry.path());
            }
        }
    }
    notes.sort_by_cached_key(|p| (p.parent() != Some(from), p.to_string_lossy().to_lowercase()));
    Folder { root: root.to_path_buf(), notes }
}

#[tauri::command(async)]
pub fn list_notes(app: tauri::AppHandle, from: String) -> Folder {
    use tauri::Manager;
    list(Path::new(&from), app.path().home_dir().ok().as_deref())
}

#[tauri::command(async)]
pub fn find_note(from: String, name: String) -> Option<String> {
    find(Path::new(&from), &name).map(|p| p.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn finds_notes_near_and_far() {
        let base = std::env::temp_dir().join(format!("mado-notes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        for dir in ["vault/.obsidian", "vault/a", "vault/b/deep", "vault/node_modules", "loose/sub"] {
            fs::create_dir_all(base.join(dir)).unwrap();
        }
        for file in ["a/Here.md", "b/deep/Far Away.md", "b/deep/Same.md", "a/Same.md", "node_modules/Hidden.md"] {
            fs::write(base.join("vault").join(file), "").unwrap();
        }
        fs::write(base.join("outside.md"), "").unwrap();
        let base = base.canonicalize().unwrap();
        let from = base.join("vault/a");
        let found = |name: &str| find(&from, name).map(|p| p.strip_prefix(&base).unwrap().to_string_lossy().into_owned());

        assert_eq!(found("Here.md").as_deref(), Some("vault/a/Here.md"));
        assert_eq!(found("Same.md").as_deref(), Some("vault/a/Same.md"));
        assert_eq!(found("far away.md").as_deref(), Some("vault/b/deep/Far Away.md"));
        assert_eq!(found("deep/Same.md").as_deref(), Some("vault/b/deep/Same.md"));
        assert_eq!(found("Hidden.md"), None);
        assert_eq!(found("outside.md"), None, "never searches above the vault");
        assert_eq!(find(&base.join("loose"), "Here.md"), None);

        let listed = |dir: &str, home: Option<&Path>| -> Vec<String> {
            let folder = list(&base.join(dir), home);
            folder.notes.iter().map(|p| p.strip_prefix(&folder.root).unwrap().to_string_lossy().into_owned()).collect()
        };
        assert_eq!(listed("vault/a", None), ["a/Here.md", "a/Same.md", "b/deep/Far Away.md", "b/deep/Same.md"]);
        assert_eq!(listed("", None).len(), 5, "a loose folder includes the ones inside it");
        assert_eq!(listed("", Some(&base.join(""))), ["outside.md"], "the home folder does not");
        fs::remove_dir_all(&base).unwrap();
    }
}
