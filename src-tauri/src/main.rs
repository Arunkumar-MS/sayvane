// Prevents an additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The app starts itself a second time to run the experimental TinyASR engine.
    if std::env::args().nth(1).as_deref() == Some(sayvane_lib::speech::tiny_worker::ARG) {
        return sayvane_lib::speech::tiny_worker::run();
    }
    sayvane_lib::run();
}
