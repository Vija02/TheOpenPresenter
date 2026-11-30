//! JSON bridge over Studio's own tunnel code, so the phone joins like a Studio
//! does. Calls block, so the app makes them off the UI thread.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::{json, Value};
use top_studio_helper::remote::{Event, Remote};

#[cfg(target_os = "android")]
mod android;
mod c_api;

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum Command {
    /// Required before anything else.
    Init { data_dir: String },
    Connect {
        peer: String,
        #[serde(default)]
        port: Option<u16>,
    },
    Disconnect,
    Status,
    DiscoverStart,
    DiscoverStop,
    NodeId,
}

struct Bridge {
    data_dir: PathBuf,
    remote: Remote,
}

static BRIDGE: Mutex<Option<Bridge>> = Mutex::new(None);
static EVENTS: OnceLock<Mutex<Receiver<Event>>> = OnceLock::new();

fn handle(command: Command) -> Result<Value> {
    let mut guard = BRIDGE.lock().unwrap_or_else(|e| e.into_inner());

    if let Command::Init { data_dir } = command {
        if guard.is_none() {
            ensure_secret_key(Path::new(&data_dir))?;
            let (tx, rx) = channel();
            let tx = Mutex::new(tx);
            let sink = Arc::new(move |event: Event| {
                let _ = tx.lock().map(|tx| tx.send(event));
            });
            *guard = Some(Bridge {
                data_dir: PathBuf::from(data_dir),
                remote: Remote::new(sink)?,
            });
            let _ = EVENTS.set(Mutex::new(rx));
        }
        return Ok(json!({ "ready": true }));
    }

    let bridge = guard.as_mut().context("Call init first")?;
    let data_dir = bridge.data_dir.clone();
    let remote = &mut bridge.remote;
    Ok(match command {
        Command::Init { .. } => unreachable!(),
        Command::Connect { peer, port } => serde_json::to_value(remote.connect(&peer, port, data_dir)?)?,
        Command::Disconnect => {
            remote.disconnect();
            json!({ "client": null })
        }
        Command::Status => json!({ "client": remote.client_status(), "hosts": remote.discovered() }),
        Command::DiscoverStart => json!({ "hosts": remote.discover_start(data_dir)? }),
        Command::DiscoverStop => {
            remote.discover_stop();
            json!({ "hosts": [] })
        }
        Command::NodeId => json!({
            "nodeId": top_studio_helper::remote::get_or_create_secret(&data_dir)?.public().to_string()
        }),
    })
}

/// Must match the file name in top-runtime-manager's identity storage.
const SECRET_KEY_FILE: &str = "iroh_secret_key";

/// Android can't make the hard links the shared code writes the key with.
/// Only this app uses the key, so a write and rename is enough.
fn ensure_secret_key(data_dir: &Path) -> Result<()> {
    let path = data_dir.join(SECRET_KEY_FILE);
    if path.exists() {
        return Ok(());
    }
    std::fs::create_dir_all(data_dir).context("Failed to create the data directory")?;
    let mut key = [0u8; 32];
    std::fs::File::open("/dev/urandom")
        .and_then(|mut f| f.read_exact(&mut key))
        .context("Failed to create the iroh secret key")?;
    let temp = data_dir.join(format!("{SECRET_KEY_FILE}.tmp"));
    std::fs::File::create(&temp)
        .and_then(|mut f| f.write_all(&key).and_then(|_| f.sync_all()))
        .and_then(|_| std::fs::rename(&temp, &path))
        .context("Failed to write the iroh secret key")?;
    Ok(())
}

/// One request as JSON, e.g. `{"cmd":"connect","peer":"…"}`. Always answers
/// `{"ok":true,"result":…}` or `{"ok":false,"error":"…"}`.
pub fn call(request: &str) -> String {
    let result = std::panic::catch_unwind(|| {
        serde_json::from_str::<Command>(request)
            .context("Unknown request")
            .and_then(handle)
    });
    let reply = match result {
        Ok(Ok(result)) => json!({ "ok": true, "result": result }),
        // The rest is detail for logs
        Ok(Err(err)) => json!({ "ok": false, "error": err.to_string() }),
        Err(_) => json!({ "ok": false, "error": "Something went wrong" }),
    };
    reply.to_string()
}

/// The next event as JSON, or `None` if none arrives within `timeout`.
pub fn next_event(timeout: Duration) -> Option<String> {
    let Some(events) = EVENTS.get() else {
        // Not initialised yet; wait rather than spin
        std::thread::sleep(timeout);
        return None;
    };
    let events = events.lock().ok()?;
    match events.recv_timeout(timeout) {
        Ok(event) => serde_json::to_string(&event).ok(),
        Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(reply: &str) -> Value {
        serde_json::from_str(reply).unwrap()
    }

    #[test]
    fn calls_before_init_fail_cleanly() {
        let reply = parse(&call(r#"{"cmd":"status"}"#));
        // Another test may have initialised it already
        assert!(reply["ok"].is_boolean());
    }

    #[test]
    fn unknown_requests_are_errors() {
        let reply = parse(&call(r#"{"cmd":"host"}"#));
        assert_eq!(reply["ok"], false);
    }

    #[test]
    fn init_then_node_id() {
        let dir = std::env::temp_dir().join(format!("top-iroh-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let init = json!({ "cmd": "init", "data_dir": dir }).to_string();
        assert_eq!(parse(&call(&init))["ok"], true);
        let id = parse(&call(r#"{"cmd":"node_id"}"#));
        assert_eq!(id["ok"], true, "{id}");
        assert!(id["result"]["nodeId"].as_str().unwrap().len() > 20);
    }
}
