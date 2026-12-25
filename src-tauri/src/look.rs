#[tauri::command]
pub fn save_look(app: tauri::AppHandle, look: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use tauri::Manager;
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let file = dir.join("look");
        if std::fs::read_to_string(&file).is_ok_and(|old| old == look) {
            return Ok(());
        }
        std::fs::create_dir_all(&dir).and_then(|()| std::fs::write(&file, look)).map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, look);
        Ok(())
    }
}
