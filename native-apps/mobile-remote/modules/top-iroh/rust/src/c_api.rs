//! C functions for iOS.
//! Strings returned here must be released with `top_iroh_free`.

use std::ffi::{c_char, CStr, CString};
use std::time::Duration;

fn into_raw(s: String) -> *mut c_char {
    CString::new(s).map(CString::into_raw).unwrap_or(std::ptr::null_mut())
}

/// # Safety
/// `request` must be a valid NUL-terminated string.
#[no_mangle]
pub unsafe extern "C" fn top_iroh_call(request: *const c_char) -> *mut c_char {
    if request.is_null() {
        return into_raw(crate::call(""));
    }
    let request = CStr::from_ptr(request).to_string_lossy();
    into_raw(crate::call(&request))
}

/// NULL when nothing arrived within `timeout_ms`.
#[no_mangle]
pub extern "C" fn top_iroh_next_event(timeout_ms: u32) -> *mut c_char {
    match crate::next_event(Duration::from_millis(timeout_ms.into())) {
        Some(event) => into_raw(event),
        None => std::ptr::null_mut(),
    }
}

/// # Safety
/// `s` must come from this library, and be freed only once.
#[no_mangle]
pub unsafe extern "C" fn top_iroh_free(s: *mut c_char) {
    if !s.is_null() {
        drop(CString::from_raw(s));
    }
}
