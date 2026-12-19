//! Native helper for TheOpenPresenter Studio.

use std::io::{BufRead, IsTerminal, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;
use top_runtime_manager::Layout;
use top_studio_helper::{
    audio::{device, feed::Cause, monitor, session, upload},
    cli,
    protocol::{encode, parse_line, Command, Response},
    remote::Event,
    service::Helper,
};

static INTERRUPTED: AtomicBool = AtomicBool::new(false);

#[cfg(unix)]
fn install_interrupt_handler() {
    extern "C" fn handle(_: libc::c_int) {
        INTERRUPTED.store(true, Ordering::SeqCst);
    }
    unsafe {
        libc::signal(libc::SIGINT, handle as *const () as libc::sighandler_t);
        libc::signal(libc::SIGTERM, handle as *const () as libc::sighandler_t);
    }
}

#[cfg(windows)]
fn install_interrupt_handler() {
    // Windows terminates on Ctrl-C by default. The lock entry is dropped by
    // the next reader once our pid is gone, so nothing is left advertised.
}

fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_ansi(std::io::stderr().is_terminal())
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_env("TOP_STUDIO_HELPER_LOG")
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let parsed = cli::parse(std::env::args().skip(1), std::io::stdin().is_terminal());

    let options = parsed.options;
    let layout = || match options.root.clone() {
        Some(root) => Ok(Layout::new(root)),
        None => Layout::discover(),
    };

    match parsed.cli {
        cli::Cli::Help => {
            print!("{}", cli::USAGE);
            Ok(())
        }
        cli::Cli::Version => {
            println!("top-studio-helper {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        // No layout needed, and must stay instant: the app waits on it.
        cli::Cli::GrabInput => top_studio_helper::input::grab_input(),
        cli::Cli::AudioDevices => audio_devices(options),
        cli::Cli::AudioMonitor => audio_monitor(options),
        cli::Cli::AudioRecord => audio_record(options),
        cli::Cli::AudioUpload(dir) => audio_upload(&dir, options.json),
        cli::Cli::AudioRecover => audio_recover(&recordings_dir(&options)),
        cli::Cli::Serve => {
            // One line per event, written under the stdout lock so it can't
            // interleave with a response. Errors are ignored: `println!`
            // would panic once the shell has closed stdout.
            let events = Arc::new(|event: Event| {
                let _ = writeln!(std::io::stdout().lock(), "{}", encode(&event));
            });
            serve(Helper::with_events(layout()?, events))
        }
        cli::Cli::RemoteDiscover => remote_discover(layout()?),
        cli::Cli::RemoteStart => remote_start(Helper::new(layout()?), options),
        cli::Cli::RemoteStatus => remote_status(Helper::new(layout()?), options),
        cli::Cli::RemoteConnect(peer) => remote_connect(Helper::new(layout()?), peer, options),
    }
}

fn recordings_dir(options: &cli::Options) -> PathBuf {
    options.out.clone().unwrap_or_else(|| "recordings".into())
}

fn audio_devices(options: cli::Options) -> Result<()> {
    let devices: Vec<_> = device::list().into_iter().map(|d| d.info).collect();
    if options.json {
        println!("{}", serde_json::to_string_pretty(&devices)?);
        return Ok(());
    }
    if devices.is_empty() {
        println!("No audio inputs found.");
    }
    for d in devices {
        println!(
            "{}\n  {} channels, {} Hz, {}\n  {}",
            d.name, d.channels, d.sample_rate, d.system, d.id
        );
    }
    Ok(())
}

fn audio_monitor(options: cli::Options) -> Result<()> {
    install_interrupt_handler();
    // Closed when the app goes away, however it goes
    std::thread::spawn(|| {
        let _ = std::io::copy(&mut std::io::stdin().lock(), &mut std::io::sink());
        INTERRUPTED.store(true, Ordering::SeqCst);
    });
    monitor::run(
        &options.device.unwrap_or_default(),
        || INTERRUPTED.load(Ordering::SeqCst),
        |event| {
            if writeln!(std::io::stdout().lock(), "{}", encode(&event)).is_err() {
                INTERRUPTED.store(true, Ordering::SeqCst);
            }
        },
    );
    Ok(())
}

fn audio_recover(out: &Path) -> Result<()> {
    for dir in session::recover(out)? {
        println!("Recovered {}", dir.display());
    }
    Ok(())
}

fn device_key(out: &Path, device: &str) -> Result<String> {
    let path = out.join("computer-id");
    let computer = match std::fs::read_to_string(&path) {
        Ok(id) => id,
        Err(_) => {
            let id = uuid::Uuid::new_v4().simple().to_string();
            std::fs::create_dir_all(out)?;
            std::fs::write(&path, &id)?;
            id
        }
    };
    let device = uuid::Uuid::new_v5(&uuid::Uuid::NAMESPACE_OID, device.as_bytes());
    let device = device.simple().to_string();
    Ok(format!("{}:{}", computer.trim(), &device[..16]))
}

fn audio_upload(dir: &Path, json: bool) -> Result<()> {
    install_interrupt_handler();
    if json {
        stop_when_stdin_closes();
    }
    if let Some(out) = dir.canonicalize()?.parent() {
        audio_recover(out)?;
    }
    send(dir, None, json)
}

/// How the app stops it, however the app goes away
fn stop_when_stdin_closes() {
    std::thread::spawn(|| {
        let _ = std::io::copy(&mut std::io::stdin().lock(), &mut std::io::sink());
        INTERRUPTED.store(true, Ordering::SeqCst);
    });
}

fn report(event: serde_json::Value) {
    let _ = writeln!(std::io::stdout().lock(), "{event}");
}

fn send(dir: &Path, target: Option<upload::Target>, json: bool) -> Result<()> {
    let live = !json && std::io::stdout().is_terminal();
    let mut last = upload::Progress::default();
    let stop = || INTERRUPTED.load(Ordering::SeqCst);
    upload::upload(dir, target, stop, |progress| {
        if live && progress != last {
            let mb = |bytes: u64| bytes as f64 / 1e6;
            print!(
                "\rSent {:.1} of {:.1} MB  ",
                mb(progress.sent),
                mb(progress.recorded)
            );
            let _ = std::io::stdout().flush();
            last = progress;
        }
    })?;
    let sent = !stop() && upload::clean_up(dir)?;
    if json {
        report(serde_json::json!({ "event": if sent { "sent" } else { "unsent" }, "dir": dir }));
    } else if stop() {
        println!(
            "\nNot all sent. Carry on with: audio upload {}",
            dir.display()
        );
    } else if sent {
        println!("\nAll sent, so the copy here was deleted");
    } else {
        println!(
            "\nSome of it couldn't be sent, and is still in {}",
            dir.display()
        );
    }
    Ok(())
}

fn audio_record(options: cli::Options) -> Result<()> {
    let out = recordings_dir(&options);
    if let Err(e) = audio_recover(&out) {
        eprintln!("{e:#}");
    }

    install_interrupt_handler();
    let json = options.json;
    if json {
        stop_when_stdin_closes();
    } else if std::io::stdin().is_terminal() {
        // Windows has no interrupt handler, so Enter stops it properly there
        std::thread::spawn(|| {
            if std::io::stdin().lock().lines().next().is_some() {
                INTERRUPTED.store(true, Ordering::SeqCst);
            }
        });
    }
    let target = match (&options.server, &options.code) {
        (Some(server), Some(code)) => {
            let wanted = options.device.as_deref().unwrap_or_default();
            let info = device::find(wanted)?.info;
            let key = device_key(&out, &info.id)?;
            let target = upload::pair(server, code, &key, &info.name)?;
            upload::renew_credential(&out, &target)?;
            Some(target)
        }
        (Some(server), None) => {
            let credential = std::env::var("TOP_CAPTURE_CREDENTIAL").map_err(|_| {
                anyhow::anyhow!("Give --code, or the device's credential in TOP_CAPTURE_CREDENTIAL")
            })?;
            let target = upload::join(server, credential.trim())?;
            upload::renew_credential(&out, &target)?;
            Some(target)
        }
        _ => None,
    };
    let mut sending = None;
    let deadline = options
        .duration
        .and_then(|s| Instant::now().checked_add(Duration::from_secs(s)));
    let stop =
        || INTERRUPTED.load(Ordering::SeqCst) || deadline.is_some_and(|at| Instant::now() >= at);

    let live = std::io::stdout().is_terminal();
    let mut shown = Instant::now();
    let mut levels_shown = Instant::now();
    // Selecting text in a Windows console blocks printing, which mustn't
    // block the recording
    let (say, lines) = std::sync::mpsc::sync_channel::<String>(64);
    std::thread::spawn(move || {
        for line in lines {
            print!("{line}");
            let _ = std::io::stdout().flush();
        }
    });
    let say = move |line: String| {
        let _ = say.try_send(line);
    };
    let tell = |event: serde_json::Value| say(format!("{event}\n"));
    let dir = session::record(
        &session::Options {
            device: options.device.unwrap_or_default(),
            channels: options.channels,
            out,
        },
        stop,
        |event| match event {
            session::Event::Started(device, dir) => {
                if json {
                    tell(serde_json::json!({
                        "event": "started", "dir": dir, "device": device.name,
                        "channels": device.channels, "sampleRate": device.sample_rate,
                    }));
                } else {
                    say(format!(
                        "Recording {} ({} channels, {} Hz, {}) to {}\nPress Enter to stop.\n\n",
                        device.name,
                        device.channels,
                        device.sample_rate,
                        device.system,
                        dir.display()
                    ));
                }
                if let (None, Some(target)) = (&sending, &target) {
                    let (dir, target) = (dir.to_path_buf(), target.clone());
                    let stop = || INTERRUPTED.load(Ordering::SeqCst);
                    sending = Some(std::thread::spawn(move || {
                        upload::upload(&dir, Some(target), stop, |_| {})
                    }));
                }
            }
            session::Event::Progress(length, meters) if json => {
                if levels_shown.elapsed() >= Duration::from_millis(100) {
                    levels_shown = Instant::now();
                    tell(serde_json::json!({ "event": "levels", "peaks": meters.take_peaks() }));
                }
                if shown.elapsed() >= Duration::from_secs(1) {
                    shown = Instant::now();
                    tell(serde_json::json!({ "event": "recording", "seconds": length.as_secs() }));
                }
            }
            session::Event::Dropout(length, cause) if json => tell(serde_json::json!({
                "event": "dropout", "ms": length.as_millis() as u64,
                "cause": match cause { Cause::BufferFull => "bufferFull", Cause::Device => "device" },
            })),
            session::Event::NoSignal if json => tell(serde_json::json!({ "event": "noSignal" })),
            session::Event::Waiting(reason) if json => {
                tell(serde_json::json!({ "event": "waiting", "reason": reason }))
            }
            session::Event::Progress(length, meters) => {
                if live && shown.elapsed() >= Duration::from_millis(250) {
                    shown = Instant::now();
                    let secs = length.as_secs();
                    say(format!(
                        "\r{:02}:{:02}:{:02}  {}  buffer {}%",
                        secs / 3600,
                        secs / 60 % 60,
                        secs % 60,
                        meters.take_peaks().into_iter().map(bar).collect::<String>(),
                        meters.buffer_peak()
                    ));
                }
            }
            session::Event::Dropout(length, cause) => say(format!(
                "\nLost {} ms, filled with silence: {}\n",
                length.as_millis(),
                match cause {
                    Cause::BufferFull => "this computer couldn't save it fast enough",
                    Cause::Device => "it never arrived from the device",
                }
            )),
            session::Event::NoSignal => say(
                "\nEvery channel is completely silent. Check what the mixer sends over USB and, \
                 on a Mac, that this app may use the microphone.\n"
                    .into(),
            ),
            session::Event::Waiting(reason) => say(format!(
                "\n{reason}. Waiting for the device to come back…\n"
            )),
        },
    )?;
    if json {
        report(serde_json::json!({ "event": "saved", "dir": dir }));
    } else {
        println!("\nSaved to {}", dir.display());
    }
    if let Some(sending) = sending {
        // The same signal stopped the recording. From here it stops sending
        let result = sending.join();
        result.map_err(|_| anyhow::anyhow!("Uploading crashed"))??;
        // The app sends the rest with `audio upload`, which it can stop
        if !json {
            INTERRUPTED.store(false, Ordering::SeqCst);
            send(&dir, None, false)?;
        }
    }
    Ok(())
}

/// One character per channel: `·` is no signal, `!` is clipping
fn bar(peak: f32) -> char {
    let db = 20.0 * peak.max(1e-6).log10();
    match db {
        _ if peak >= 0.999 => '!',
        db if db < -60.0 => '·',
        db => ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'][((db + 60.0) / 7.5).min(7.0) as usize],
    }
}

fn remote_status(mut helper: Helper, options: cli::Options) -> Result<()> {
    let result = helper.handle(Command::RemoteStatus)?;
    if options.json {
        println!("{}", serde_json::to_string_pretty(&result)?);
    } else if result["enabled"] == true {
        println!("Remote access is on.");
        println!("\nTicket:\n{}", result["ticket"].as_str().unwrap_or(""));
    } else {
        println!("Remote access is off.");
    }
    Ok(())
}

fn remote_start(mut helper: Helper, options: cli::Options) -> Result<()> {
    let result = helper.handle(Command::RemoteStart {
        port: options.port,
        name: None,
    })?;
    if options.json {
        println!("{}", serde_json::to_string(&result)?);
    } else {
        println!("Remote access is on. Share this ticket:\n");
        println!("{}", result["ticket"].as_str().unwrap_or(""));
        println!("\nPress Ctrl-C to stop.\n");
    }

    install_interrupt_handler();
    while !INTERRUPTED.load(Ordering::SeqCst) {
        helper.pump();
        std::thread::sleep(Duration::from_millis(200));
    }

    println!("Stopping…");
    helper.shutdown();
    Ok(())
}

fn remote_discover(layout: Layout) -> Result<()> {
    let events = Arc::new(|event: Event| match event {
        Event::HostDiscovered { host } => {
            let port = host.port.map(|p| format!(", port {p}")).unwrap_or_default();
            println!("+ {}{port}\n  {}", host.name, host.id);
        }
        Event::HostExpired { id } => println!("- {id}"),
        Event::TunnelClosed { .. } => {}
    });
    let mut helper = Helper::with_events(layout, events);
    helper.handle(Command::DiscoverStart)?;
    println!("Looking for Studios on this network. Press Ctrl-C to stop.\n");

    install_interrupt_handler();
    while !INTERRUPTED.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(200));
    }
    helper.shutdown();
    Ok(())
}

fn remote_connect(mut helper: Helper, peer: String, options: cli::Options) -> Result<()> {
    let result = helper.handle(Command::RemoteConnect {
        peer,
        port: options.port,
    })?;
    if options.json {
        println!("{}", serde_json::to_string(&result)?);
    } else {
        println!("Connected. Open this in a browser:\n");
        println!("{}", result["local_url"].as_str().unwrap_or(""));
        println!("\nPress Ctrl-C to disconnect.\n");
    }

    install_interrupt_handler();
    while !INTERRUPTED.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(200));
    }

    println!("Disconnecting…");
    helper.shutdown();
    Ok(())
}

fn serve(mut helper: Helper) -> Result<()> {
    tracing::info!("Helper ready (root: {})", helper.layout.root().display());

    // On its own thread so the loop can `pump` between commands.
    let (lines_tx, lines) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            if lines_tx.send(line).is_err() {
                break;
            }
        }
    });

    loop {
        let line = match lines.recv_timeout(Duration::from_millis(500)) {
            Ok(Ok(line)) => line,
            // Skip, rather than exit without cleaning up.
            Ok(Err(e)) if e.kind() == std::io::ErrorKind::InvalidData => {
                tracing::warn!("Ignoring a line that isn't UTF-8");
                continue;
            }
            Ok(Err(e)) => {
                tracing::warn!("Reading stdin failed: {e}");
                break;
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                helper.pump();
                continue;
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
        };
        helper.pump();

        let Some(parsed) = parse_line(&line) else {
            continue;
        };
        let request = match parsed {
            Ok(request) => request,
            Err(e) => {
                println!("{}", encode(&Response::err(None, e)));
                std::io::stdout().flush()?;
                continue;
            }
        };

        let id = request.id;
        let shutdown = matches!(request.command, Command::Shutdown);
        let response = match helper.handle(request.command) {
            Ok(result) => Response::ok(id, result),
            Err(e) => Response::err(id, format!("{e:#}")),
        };
        println!("{}", encode(&response));
        std::io::stdout().flush()?;

        if shutdown {
            return Ok(());
        }
    }

    // The shell is gone; don't leave a tunnel nobody controls.
    helper.shutdown();
    Ok(())
}
