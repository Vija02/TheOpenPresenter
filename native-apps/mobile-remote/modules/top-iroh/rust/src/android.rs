//! JNI entry points for `expo.modules.topiroh.IrohNative`.

use std::sync::Once;
use std::time::Duration;

use jni::objects::{JClass, JString};
use jni::sys::{jint, jstring};
use jni::JNIEnv;

static LOGGER: Once = Once::new();

fn init_logging() {
    LOGGER.call_once(|| {
        android_logger::init_once(
            android_logger::Config::default()
                .with_tag("TopIroh")
                // Info includes iroh's per-packet spans
                .with_max_level(log::LevelFilter::Warn),
        );
    });
}

#[no_mangle]
pub extern "system" fn Java_expo_modules_topiroh_IrohNative_call<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    request: JString<'local>,
) -> jstring {
    init_logging();
    let request: String = env.get_string(&request).map(Into::into).unwrap_or_default();
    let reply = crate::call(&request);
    env.new_string(reply)
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}

#[no_mangle]
pub extern "system" fn Java_expo_modules_topiroh_IrohNative_nextEvent<'local>(
    env: JNIEnv<'local>,
    _class: JClass<'local>,
    timeout_ms: jint,
) -> jstring {
    let timeout = Duration::from_millis(timeout_ms.max(0) as u64);
    match crate::next_event(timeout) {
        Some(event) => env
            .new_string(event)
            .map(|s| s.into_raw())
            .unwrap_or(std::ptr::null_mut()),
        None => std::ptr::null_mut(),
    }
}
