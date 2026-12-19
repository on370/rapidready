use tauri::AppHandle;
use tauri::menu::{Menu, Submenu, MenuItem, PredefinedMenuItem};

#[cfg(target_os = "linux")]
pub fn build_menu(app: &AppHandle, lang: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let is_de = lang.to_ascii_lowercase().starts_with("de");

    let view_settings = MenuItem::with_id(
        app,
        "view_settings",
        if is_de { "Einstellungen…" } else { "Settings…" },
        true,
        Some("CmdOrCtrl+,"),
    )?;

    let quit_item = MenuItem::with_id(
        app,
        "quit_app",
        if is_de { "Beenden" } else { "Quit" },
        true,
        Some("CmdOrCtrl+Q"),
    )?;

    let file_menu = Submenu::with_items(
        app,
        if is_de { "Datei" } else { "File" },
        true,
        &[
            &view_settings,
            &PredefinedMenuItem::separator(app)?,
            &quit_item,
        ],
    )?;

    let view_import = MenuItem::with_id(
        app,
        "view_import",
        "Import",
        true,
        Some("CmdOrCtrl+1"),
    )?;

    let view_library = MenuItem::with_id(
        app,
        "view_library",
        if is_de { "Bibliothek" } else { "Library" },
        true,
        Some("CmdOrCtrl+2"),
    )?;

    let view_menu = Submenu::with_items(
        app,
        if is_de { "Ansicht" } else { "View" },
        true,
        &[
            &view_import,
            &view_library,
        ],
    )?;

    let help_item = MenuItem::with_id(
        app,
        "open_help",
        if is_de { "RapidReady-Hilfe" } else { "RapidReady Help" },
        true,
        Some("CmdOrCtrl+Shift+?"),
    )?;

    let start_tour_item = MenuItem::with_id(
        app,
        "start_guided_tour",
        if is_de { "Geführte Tour starten…" } else { "Start Guided Tour..." },
        true,
        None::<&str>,
    )?;

    let check_updates_help_item = MenuItem::with_id(
        app,
        "check_updates_help",
        if is_de { "Nach Updates suchen…" } else { "Check for Updates..." },
        true,
        None::<&str>,
    )?;

    let about_help_item = MenuItem::with_id(
        app,
        "open_about_help",
        if is_de { "Über RapidReady" } else { "About RapidReady" },
        true,
        None::<&str>,
    )?;

    let help_menu = Submenu::with_items(
        app,
        if is_de { "Hilfe" } else { "Help" },
        true,
        &[
            &help_item,
            &start_tour_item,
            &PredefinedMenuItem::separator(app)?,
            &check_updates_help_item,
            &PredefinedMenuItem::separator(app)?,
            &about_help_item,
        ],
    )?;

    Menu::with_items(
        app,
        &[
            &file_menu,
            &view_menu,
            &help_menu,
        ],
    )
}

#[cfg(not(target_os = "linux"))]
pub fn build_menu(app: &AppHandle, lang: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let is_de = lang.to_ascii_lowercase().starts_with("de");

    let about_item = MenuItem::with_id(
        app,
        "open_about",
        if is_de { "Über RapidReady" } else { "About RapidReady" },
        true,
        None::<&str>,
    )?;

    let check_updates_item = MenuItem::with_id(
        app,
        "check_updates",
        if is_de { "Nach Updates suchen…" } else { "Check for Updates..." },
        true,
        None::<&str>,
    )?;

    let app_menu = Submenu::with_items(
        app,
        "RapidReady",
        true,
        &[
            &about_item,
            &check_updates_item,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, if is_de { Some("Dienste") } else { None })?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some(if is_de { "RapidReady ausblenden" } else { "Hide RapidReady" }))?,
            &PredefinedMenuItem::hide_others(app, if is_de { Some("Andere ausblenden") } else { None })?,
            &PredefinedMenuItem::show_all(app, if is_de { Some("Alle einblenden") } else { None })?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some(if is_de { "RapidReady beenden" } else { "Quit RapidReady" }))?,
        ],
    )?;

    let file_title = if is_de {
        if cfg!(target_os = "macos") { "Ablage" } else { "Datei" }
    } else {
        "File"
    };

    let file_menu = Submenu::with_items(
        app,
        file_title,
        true,
        &[
            &PredefinedMenuItem::close_window(app, if is_de { Some("Fenster schließen") } else { None })?,
        ],
    )?;

    #[cfg(target_os = "macos")]
    let edit_menu = {
        let edit_undo = MenuItem::with_id(
            app,
            "edit_undo",
            if is_de { "Widerrufen" } else { "Undo" },
            true,
            Some("CmdOrCtrl+Z"),
        )?;

        let edit_redo = MenuItem::with_id(
            app,
            "edit_redo",
            if is_de { "Wiederholen" } else { "Redo" },
            true,
            Some("CmdOrCtrl+Shift+Z"),
        )?;

        Submenu::with_items(
            app,
            if is_de { "Bearbeiten" } else { "Edit" },
            true,
            &[
                &edit_undo,
                &edit_redo,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::cut(app, if is_de { Some("Ausschneiden") } else { None })?,
                &PredefinedMenuItem::copy(app, if is_de { Some("Kopieren") } else { None })?,
                &PredefinedMenuItem::paste(app, if is_de { Some("Einsetzen") } else { None })?,
                &PredefinedMenuItem::select_all(app, if is_de { Some("Alles auswählen") } else { None })?,
            ],
        )?
    };

    #[cfg(not(target_os = "macos"))]
    let edit_menu = Submenu::with_items(
        app,
        if is_de { "Bearbeiten" } else { "Edit" },
        true,
        &[
            &PredefinedMenuItem::undo(app, if is_de { Some("Widerrufen") } else { None })?,
            &PredefinedMenuItem::redo(app, if is_de { Some("Wiederholen") } else { None })?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, if is_de { Some("Ausschneiden") } else { None })?,
            &PredefinedMenuItem::copy(app, if is_de { Some("Kopieren") } else { None })?,
            &PredefinedMenuItem::paste(app, if is_de { Some("Einsetzen") } else { None })?,
            &PredefinedMenuItem::select_all(app, if is_de { Some("Alles auswählen") } else { None })?,
        ],
    )?;

    let view_import = MenuItem::with_id(
        app,
        "view_import",
        "Import",
        true,
        Some("CmdOrCtrl+1"),
    )?;

    let view_library = MenuItem::with_id(
        app,
        "view_library",
        if is_de { "Bibliothek" } else { "Library" },
        true,
        Some("CmdOrCtrl+2"),
    )?;

    let view_settings = MenuItem::with_id(
        app,
        "view_settings",
        if is_de { "Einstellungen…" } else { "Settings…" },
        true,
        Some("CmdOrCtrl+,"),
    )?;

    let view_menu = Submenu::with_items(
        app,
        if is_de { "Ansicht" } else { "View" },
        true,
        &[
            &view_import,
            &view_library,
            &PredefinedMenuItem::separator(app)?,
            &view_settings,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, if is_de { Some("Vollbild ein/aus") } else { None })?,
        ],
    )?;

    let minimize_label = if is_de {
        if cfg!(target_os = "macos") {
            Some("Im Dock ablegen")
        } else {
            Some("Minimieren")
        }
    } else {
        None
    };

    let window_menu = Submenu::with_items(
        app,
        if is_de { "Fenster" } else { "Window" },
        true,
        &[
            &PredefinedMenuItem::minimize(app, minimize_label)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::bring_all_to_front(app, if is_de { Some("Alle nach vorne bringen") } else { None })?,
        ],
    )?;

    let help_item = MenuItem::with_id(
        app,
        "open_help",
        if is_de { "RapidReady-Hilfe" } else { "RapidReady Help" },
        true,
        Some("CmdOrCtrl+Shift+?"),
    )?;

    let start_tour_item = MenuItem::with_id(
        app,
        "start_guided_tour",
        if is_de { "Geführte Tour starten…" } else { "Start Guided Tour..." },
        true,
        None::<&str>,
    )?;

    let check_updates_help_item = MenuItem::with_id(
        app,
        "check_updates_help",
        if is_de { "Nach Updates suchen…" } else { "Check for Updates..." },
        true,
        None::<&str>,
    )?;

    let about_help_item = MenuItem::with_id(
        app,
        "open_about_help",
        if is_de { "Über RapidReady" } else { "About RapidReady" },
        true,
        None::<&str>,
    )?;

    let help_menu = Submenu::with_items(
        app,
        if is_de { "Hilfe" } else { "Help" },
        true,
        &[
            &help_item,
            &start_tour_item,
            &PredefinedMenuItem::separator(app)?,
            &check_updates_help_item,
            &PredefinedMenuItem::separator(app)?,
            &about_help_item,
        ],
    )?;

    Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )
}
