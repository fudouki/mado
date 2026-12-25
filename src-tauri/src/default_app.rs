#[cfg(target_os = "linux")]
const DESKTOP_FILE: &str = "mado.desktop";
#[cfg(target_os = "linux")]
const MARKDOWN_MIME: &str = "text/markdown";

#[cfg(target_os = "macos")]
const MARKDOWN_UTIS: &[&str] = &["net.daringfireball.markdown", "public.markdown"];

#[cfg(target_os = "macos")]
mod ffi {
    use std::ffi::c_void;
    pub type CFStringRef = *const c_void;
    pub const K_LS_ROLES_ALL: u32 = 0xFFFF_FFFF;

    #[link(name = "CoreServices", kind = "framework")]
    unsafe extern "C" {
        pub fn LSSetDefaultRoleHandlerForContentType(
            content_type: CFStringRef,
            role: u32,
            handler_bundle_id: CFStringRef,
        ) -> i32;
        pub fn LSCopyDefaultRoleHandlerForContentType(content_type: CFStringRef, role: u32) -> CFStringRef;
    }
}

#[cfg(target_os = "macos")]
fn ns(s: &str) -> objc2::rc::Retained<objc2_foundation::NSString> {
    objc2_foundation::NSString::from_str(s)
}

#[tauri::command]
pub fn is_default_markdown_app(app: tauri::AppHandle) -> bool {
    #[cfg(target_os = "macos")]
    {
        use objc2::rc::Retained;
        use objc2_foundation::NSString;
        let ours = app.config().identifier.to_lowercase();
        let uti = ns(MARKDOWN_UTIS[0]);
        let handler = unsafe {
            ffi::LSCopyDefaultRoleHandlerForContentType(Retained::as_ptr(&uti).cast(), ffi::K_LS_ROLES_ALL)
        };
        if handler.is_null() {
            return false;
        }
        let handler = unsafe { Retained::from_raw(handler as *mut NSString) };
        handler.is_some_and(|h| h.to_string().to_lowercase() == ours)
    }
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        std::process::Command::new("xdg-mime")
            .args(["query", "default", MARKDOWN_MIME])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim() == DESKTOP_FILE)
            .unwrap_or(false)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = app;
        false
    }
}

#[tauri::command]
pub fn make_default_markdown_app(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2::rc::Retained;
        let bundle = ns(&app.config().identifier);
        for uti in MARKDOWN_UTIS {
            let uti = ns(uti);
            let status = unsafe {
                ffi::LSSetDefaultRoleHandlerForContentType(
                    Retained::as_ptr(&uti).cast(),
                    ffi::K_LS_ROLES_ALL,
                    Retained::as_ptr(&bundle).cast(),
                )
            };
            if status != 0 {
                return Err(format!(
                    "macOS refused (error {status}). Install mado in /Applications and open it once, then try again."
                ));
            }
        }
        Ok(())
    }
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        let status = std::process::Command::new("xdg-mime")
            .args(["default", DESKTOP_FILE, MARKDOWN_MIME])
            .status()
            .map_err(|e| format!("Couldn't run xdg-mime: {e}"))?;
        if status.success() { Ok(()) } else { Err("xdg-mime could not set the default app".into()) }
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux")))]
    {
        let _ = app;
        Err("Not supported on this platform".into())
    }
}
