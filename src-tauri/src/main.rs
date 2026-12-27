// У релізній збірці під Windows не відкриваємо консольне вікно.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    edir_lib::run()
}
