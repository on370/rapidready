// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // Workaround for blank WebKitGTK windows on NVIDIA + Wayland/DMA-BUF setups.
        // Respect explicit user overrides (e.g. WEBKIT_DISABLE_DMABUF_RENDERER=0).
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
            && (std::path::Path::new("/sys/module/nvidia").exists()
                || std::path::Path::new("/proc/driver/nvidia/version").exists())
        {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    rapid_ready_lib::run()
}
