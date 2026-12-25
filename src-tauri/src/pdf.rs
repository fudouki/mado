use std::sync::Mutex;
use std::time::Duration;

use serde::Deserialize;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};
use tokio::sync::oneshot;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfRequest {
    html: String,
    output_path: String,
    paper: String,
    landscape: bool,
    paginated: bool,
    margin_inches: f64,
    #[serde(default)]
    content_height_px: f64,
}

const POINTS_PER_INCH: f64 = 72.0;
const SETTLE_MS: u64 = 900;
const TIMEOUT_SECS: u64 = 60;

fn paper_points(paper: &str, landscape: bool) -> (f64, f64) {
    let (w, h) = match paper {
        "a4" => (595.28, 841.89),
        "legal" => (612.0, 1008.0),
        _ => (612.0, 792.0),
    };
    if landscape { (h, w) } else { (w, h) }
}

#[tauri::command]
pub async fn export_pdf(app: AppHandle, req: PdfRequest) -> Result<(), String> {
    let (page_w, page_h) = paper_points(&req.paper, req.landscape);
    let margin = req.margin_inches * POINTS_PER_INCH;
    let layout_w = if req.paginated { page_w - 2.0 * margin } else { page_w };

    let (loaded_tx, loaded_rx) = oneshot::channel();
    let loaded_tx = Mutex::new(Some(loaded_tx));
    let label = format!("pdf-{}", std::process::id() as u128 ^ now_nanos());
    let window = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("print.html".into()))
        .visible(false)
        .inner_size(layout_w, page_h)
        .on_page_load(move |_, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                if let Some(tx) = loaded_tx.lock().unwrap().take() {
                    let _ = tx.send(());
                }
            }
        })
        .build()
        .map_err(|e| format!("Failed to open render window: {e}"))?;

    let result = async {
        loaded_rx.await.map_err(|_| "Render window closed early".to_string())?;
        let html = serde_json::to_string(&req.html).map_err(|e| e.to_string())?;
        window
            .eval(format!("document.open();document.write({html});document.close();"))
            .map_err(|e| e.to_string())?;
        tokio::time::sleep(Duration::from_millis(SETTLE_MS)).await;

        let (done_tx, done_rx) = oneshot::channel::<Result<(), String>>();
        let out = req.output_path.clone();
        let paginated = req.paginated;
        let landscape = req.landscape;
        let content_height_px = req.content_height_px;
        window
            .with_webview(move |webview| {
                #[cfg(target_os = "macos")]
                unsafe {
                    let _ = content_height_px;
                    if paginated {
                        macos::print_to_file(webview, &out, (page_w, page_h), margin, landscape, done_tx);
                    } else {
                        macos::snapshot_to_file(webview, &out, done_tx);
                    }
                }
                #[cfg(target_os = "linux")]
                {
                    let _ = landscape;
                    let height = if paginated {
                        page_h
                    } else {
                        content_height_px * 0.75 + 2.0 * margin
                    };
                    linux::print_to_file(&webview.inner(), &out, (page_w, height), margin, done_tx);
                }
                #[cfg(not(any(target_os = "macos", target_os = "linux")))]
                {
                    let _ = (webview, out, paginated, landscape, content_height_px);
                    let _ = done_tx.send(Err("PDF export isn't available on this platform".into()));
                }
            })
            .map_err(|e| e.to_string())?;

        tokio::time::timeout(Duration::from_secs(TIMEOUT_SECS), done_rx)
            .await
            .map_err(|_| "Timed out generating PDF".to_string())?
            .map_err(|_| "PDF renderer stopped unexpectedly".to_string())?
    }
    .await;

    let _ = window.destroy();
    result
}

fn now_nanos() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default()
}

#[cfg(target_os = "linux")]
mod linux {
    use std::cell::RefCell;
    use std::rc::Rc;

    use gtk::{PageOrientation, PageSetup, PaperSize, PrintSettings, Unit};
    use tokio::sync::oneshot;
    use webkit2gtk::{PrintOperation, PrintOperationExt, WebView};

    type Done = oneshot::Sender<Result<(), String>>;

    pub fn print_to_file(webview: &WebView, path: &str, (page_w, page_h): (f64, f64), margin: f64, done: Done) {
        let settings = PrintSettings::new();
        settings.set_printer("Print to File");
        settings.set("output-file-format", Some("pdf"));
        let uri = gtk::glib::filename_to_uri(path, None).map(|u| u.to_string()).unwrap_or_else(|_| format!("file://{path}"));
        settings.set("output-uri", Some(&uri));

        let paper = PaperSize::new_custom("mado", "mado", page_w, page_h, Unit::Points);
        settings.set_paper_size(&paper);
        let setup = PageSetup::new();
        setup.set_paper_size(&paper);
        setup.set_orientation(PageOrientation::Portrait);
        setup.set_top_margin(margin, Unit::Points);
        setup.set_bottom_margin(margin, Unit::Points);
        setup.set_left_margin(margin, Unit::Points);
        setup.set_right_margin(margin, Unit::Points);

        let op = PrintOperation::new(webview);
        op.set_print_settings(&settings);
        op.set_page_setup(&setup);

        let done = Rc::new(RefCell::new(Some(done)));
        let on_fail = done.clone();
        op.connect_failed(move |_, err| {
            if let Some(tx) = on_fail.borrow_mut().take() {
                let _ = tx.send(Err(err.to_string()));
            }
        });
        op.connect_finished(move |_| {
            if let Some(tx) = done.borrow_mut().take() {
                let _ = tx.send(Ok(()));
            }
        });
        op.print();
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::cell::RefCell;
    use std::ffi::c_void;
    use std::sync::Mutex;

    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Bool, NSObject};
    use objc2::{define_class, msg_send, sel, AllocAnyThread, DefinedClass};
    use objc2_app_kit::{
        NSPaperOrientation, NSPrintInfo, NSPrintJobSavingURL, NSPrintOperation, NSPrintSaveJob,
        NSPrintingPaginationMode, NSWindow,
    };
    use objc2_foundation::{NSData, NSError, NSSize, NSString, NSURL};
    use objc2_web_kit::WKWebView;
    use tauri::webview::PlatformWebview;
    use tokio::sync::oneshot;

    type Done = oneshot::Sender<Result<(), String>>;

    pub struct DelegateIvars {
        done: Mutex<Option<Done>>,
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "MadoPdfPrintDelegate"]
        #[ivars = DelegateIvars]
        struct PrintDelegate;

        impl PrintDelegate {
            #[unsafe(method(printOperationDidRun:success:contextInfo:))]
            fn did_run(&self, _op: &NSPrintOperation, success: Bool, _ctx: *mut c_void) {
                if let Some(tx) = self.ivars().done.lock().unwrap().take() {
                    let _ = tx.send(if success.as_bool() {
                        Ok(())
                    } else {
                        Err("The print engine could not write the PDF".into())
                    });
                }
                DELEGATES.with(|d| d.borrow_mut().retain(|x| !std::ptr::eq(&**x, self)));
            }
        }
    );

    thread_local! {
        static DELEGATES: RefCell<Vec<Retained<PrintDelegate>>> = const { RefCell::new(Vec::new()) };
    }

    fn error_text(err: *mut NSError) -> String {
        if err.is_null() {
            "unknown error".into()
        } else {
            unsafe { (*err).localizedDescription().to_string() }
        }
    }

    pub unsafe fn snapshot_to_file(webview: PlatformWebview, path: &str, done: Done) {
        let wk = unsafe { &*(webview.inner() as *const WKWebView) };
        let path = path.to_owned();
        let done = Mutex::new(Some(done));
        let handler = RcBlock::new(move |data: *mut NSData, err: *mut NSError| {
            let result = if data.is_null() {
                Err(error_text(err))
            } else {
                let bytes = unsafe { (*data).to_vec() };
                std::fs::write(&path, bytes).map_err(|e| e.to_string())
            };
            if let Some(tx) = done.lock().unwrap().take() {
                let _ = tx.send(result);
            }
        });
        unsafe { wk.createPDFWithConfiguration_completionHandler(None, &handler) };
    }

    pub unsafe fn print_to_file(
        webview: PlatformWebview,
        path: &str,
        (page_w, page_h): (f64, f64),
        margin: f64,
        landscape: bool,
        done: Done,
    ) {
        let wk = unsafe { &*(webview.inner() as *const WKWebView) };
        let window = unsafe { &*(webview.ns_window() as *const NSWindow) };

        let info = NSPrintInfo::sharedPrintInfo();
        let info: Retained<NSPrintInfo> = unsafe { msg_send![&*info, copy] };
        info.setPaperSize(NSSize::new(page_w, page_h));
        info.setOrientation(if landscape { NSPaperOrientation::Landscape } else { NSPaperOrientation::Portrait });
        info.setTopMargin(margin);
        info.setBottomMargin(margin);
        info.setLeftMargin(margin);
        info.setRightMargin(margin);
        info.setHorizontalPagination(NSPrintingPaginationMode::Fit);
        info.setVerticalPagination(NSPrintingPaginationMode::Automatic);
        info.setHorizontallyCentered(false);
        info.setVerticallyCentered(false);
        unsafe {
            info.setJobDisposition(NSPrintSaveJob);
            let url = NSURL::fileURLWithPath(&NSString::from_str(path));
            let url: &AnyObject = &url;
            info.dictionary().setObject_forKey(url, objc2::runtime::ProtocolObject::from_ref(NSPrintJobSavingURL));
        }

        let op = unsafe { wk.printOperationWithPrintInfo(&info) };
        op.setShowsPrintPanel(false);
        op.setShowsProgressPanel(false);
        if let Some(view) = op.view() {
            view.setFrame(wk.frame());
        }

        let delegate = PrintDelegate::alloc().set_ivars(DelegateIvars { done: Mutex::new(Some(done)) });
        let delegate: Retained<PrintDelegate> = unsafe { msg_send![super(delegate), init] };
        DELEGATES.with(|d| d.borrow_mut().push(delegate.clone()));
        unsafe {
            op.runOperationModalForWindow_delegate_didRunSelector_contextInfo(
                window,
                Some(&delegate),
                Some(sel!(printOperationDidRun:success:contextInfo:)),
                std::ptr::null_mut(),
            );
        }
    }
}
