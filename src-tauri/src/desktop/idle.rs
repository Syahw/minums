//! System-wide idle time (seconds since the last keyboard/mouse input).
//! Used to hold reminders while the user is away from the computer.

/// Returns `None` on platforms where idle time can't be determined.
pub fn idle_seconds() -> Option<u64> {
    imp::idle_seconds()
}

#[cfg(target_os = "macos")]
mod imp {
    // Quartz Event Services; part of CoreGraphics, always available.
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
    }
    const HID_SYSTEM_STATE: i32 = 1;
    const ANY_INPUT_EVENT: u32 = u32::MAX;

    pub fn idle_seconds() -> Option<u64> {
        // SAFETY: pure query with constant arguments.
        let secs = unsafe { CGEventSourceSecondsSinceLastEventType(HID_SYSTEM_STATE, ANY_INPUT_EVENT) };
        (secs.is_finite() && secs >= 0.0).then_some(secs as u64)
    }
}

#[cfg(windows)]
mod imp {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    pub fn idle_seconds() -> Option<u64> {
        let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        // SAFETY: `info` is a properly sized, initialised LASTINPUTINFO.
        let ok = unsafe { GetLastInputInfo(&mut info) } != 0;
        if !ok {
            return None;
        }
        // Both are 32-bit tick counts; wrapping_sub handles the ~49.7-day rollover.
        let now = unsafe { GetTickCount() };
        Some(u64::from(now.wrapping_sub(info.dwTime)) / 1000)
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod imp {
    pub fn idle_seconds() -> Option<u64> {
        None
    }
}
