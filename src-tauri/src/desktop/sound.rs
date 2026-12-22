//! The reminder chime. Played by Minums itself (not the OS notification) so it
//! works whether the reminder shows on the island, as a notification, or both.

/// Fire-and-forget: never blocks and never fails loudly.
pub fn play_reminder() {
    #[cfg(target_os = "macos")]
    {
        // "Bottle" ships with every macOS and is a soft, watery pop.
        let _ = std::process::Command::new("/usr/bin/afplay")
            .arg("/System/Library/Sounds/Bottle.aiff")
            .spawn()
            .map(|mut child| std::thread::spawn(move || child.wait()));
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Diagnostics::Debug::MessageBeep;
        use windows_sys::Win32::UI::WindowsAndMessaging::MB_OK;
        // The user's own "Asterisk" system sound, so it follows their sound scheme.
        // SAFETY: MessageBeep takes a plain flag and has no preconditions.
        unsafe { MessageBeep(MB_OK) };
    }
}
