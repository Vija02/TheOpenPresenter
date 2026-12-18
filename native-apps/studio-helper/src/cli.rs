//! Command line: the desktop shell (`serve`) or a person at a terminal.

use std::path::PathBuf;

#[derive(Debug, PartialEq, Eq)]
pub enum Cli {
    Serve,
    RemoteStart,
    RemoteStatus,
    RemoteConnect(String),
    RemoteDiscover,
    /// The grab stays with the device, which the app keeps open.
    GrabInput,
    AudioDevices,
    AudioMonitor,
    AudioRecord,
    AudioRecover,
    AudioUpload(PathBuf),
    Help,
    Version,
}

#[derive(Debug, Default)]
pub struct Options {
    pub root: Option<PathBuf>,
    pub port: Option<u16>,
    pub json: bool,
    pub device: Option<String>,
    pub channels: Option<String>,
    pub out: Option<PathBuf>,
    pub server: Option<String>,
    pub code: Option<String>,
    /// Seconds
    pub duration: Option<u64>,
}

#[derive(Debug)]
pub struct Parsed {
    pub cli: Cli,
    pub options: Options,
}

/// `interactive` (stdin is a terminal) decides what a bare invocation means.
pub fn parse<I>(args: I, interactive: bool) -> Parsed
where
    I: IntoIterator<Item = String>,
{
    let args: Vec<String> = args.into_iter().collect();
    let mut options = Options::default();
    let mut duration_given = false;
    let mut positional: Vec<String> = Vec::new();
    let mut index = 0;

    while index < args.len() {
        let arg = &args[index];
        let mut next = || {
            index += 1;
            args.get(index).cloned()
        };
        match arg.split_once('=') {
            Some(("--root", value)) => options.root = Some(PathBuf::from(value)),
            Some(("--port", value)) => options.port = value.parse().ok(),
            Some(("--device", value)) => options.device = Some(value.into()),
            Some(("--channels", value)) => options.channels = Some(value.into()),
            Some(("--out", value)) => options.out = Some(PathBuf::from(value)),
            Some(("--server", value)) => options.server = Some(value.into()),
            Some(("--code", value)) => options.code = Some(value.into()),
            Some(("--duration", value)) => {
                duration_given = true;
                options.duration = value.parse().ok();
            }
            _ if arg == "--device" => options.device = next(),
            _ if arg == "--channels" => options.channels = next(),
            _ if arg == "--out" => options.out = next().map(PathBuf::from),
            _ if arg == "--server" => options.server = next(),
            _ if arg == "--code" => options.code = next(),
            _ if arg == "--duration" => {
                duration_given = true;
                options.duration = next().and_then(|v| v.parse().ok());
            }
            _ if arg == "--root" => options.root = next().map(PathBuf::from),
            _ if arg == "--port" => options.port = next().and_then(|v| v.parse().ok()),
            _ if arg == "--json" => options.json = true,
            _ => positional.push(arg.clone()),
        }
        index += 1;
    }

    let bad_duration = duration_given && options.duration.is_none();

    let cli = match positional.first().map(String::as_str) {
        Some("serve") => Cli::Serve,
        Some("grab-input") => Cli::GrabInput,
        Some("audio") => match positional.get(1).map(String::as_str) {
            Some("devices") | Some("list") => Cli::AudioDevices,
            Some("monitor") if options.device.is_some() => Cli::AudioMonitor,
            Some("record")
                if options.device.is_some()
                    && !bad_duration
                    && (options.code.is_none() || options.server.is_some()) =>
            {
                Cli::AudioRecord
            }
            Some("upload") => match positional.get(2) {
                Some(folder) => Cli::AudioUpload(folder.into()),
                None => Cli::Help,
            },
            Some("recover") => Cli::AudioRecover,
            _ => Cli::Help,
        },
        Some("remote") => match positional.get(1).map(String::as_str) {
            Some("start") | Some("on") => Cli::RemoteStart,
            Some("discover") | Some("list") => Cli::RemoteDiscover,
            Some("connect") | Some("join") => match positional.get(2) {
                Some(peer) => Cli::RemoteConnect(peer.clone()),
                None => Cli::Help,
            },
            // A typo must never start a tunnel.
            _ => Cli::RemoteStatus,
        },
        Some("--version" | "-V" | "version") => Cli::Version,
        Some("--help" | "-h" | "help") => Cli::Help,
        None if !interactive => Cli::Serve,
        _ => Cli::Help,
    };

    Parsed { cli, options }
}

pub const USAGE: &str = "\
TheOpenPresenter helper

Native pieces of the desktop app that Electron can't do by itself.
Embedded in the app as a sidecar; usable directly from a terminal.

USAGE:
    top-studio-helper [SUBCOMMAND] [OPTIONS]

SUBCOMMANDS:
    serve              Speak newline-delimited JSON on stdin/stdout.
    remote [start|status]
                       Peer-to-peer access to the running server, for
                       reaching it from outside the building without port
                       forwarding. `start` runs in the foreground, prints a
                       ticket to share, and stops on Ctrl-C. Start the
                       server first with `top-runtime-manager start`.
    remote connect <TICKET|ID>
                       Join another computer's server and serve it here on
                       a local port. Takes a ticket from `remote start` or
                       just its endpoint ID. Without --port, uses the
                       host's own port if it's free here. Stops on Ctrl-C.
    remote discover    List Studios hosting on this network as they appear.
    audio devices      List audio inputs and how many channels each has.
    audio monitor --device <NAME|ID>
                       Print levels as JSON lines until stdin closes (used by
                       the app).
    audio record --device <NAME|ID>
                       Record every channel to its own FLAC file. Stops on
                       Ctrl-C or Enter. Carries on if the device is
                       unplugged and comes back.
    audio recover      Finish recordings that a crash cut off.
    audio upload <FOLDER>
                       Carry on sending a recording that was cut off.
    grab-input         Grab the input device on fd 3 (Linux, used by the app).

OPTIONS:
    --root <DIR>       Where runtimes and data live. Must match the runtime
                       manager's. [env: TOP_RUNTIME_ROOT]
    --port <PORT>      With `start`: forward to this local port instead of
                       the runtime's. With `connect`: the local port to
                       serve on, if free.
    --device <NAME|ID> What to record from. Part of the name is enough.
    --channels <LIST>  Which channels, with optional names and stereo pairs,
                       eg. \"1=Vocals,2-8,17+18=Main\". [default: all]
    --out <DIR>        Where recordings go. [default: ./recordings]
    --duration <SECS>  Stop by itself after this long.
    --server <URL> --code <CODE>
                       Also send it to a project that is recording. The code
                       is what follows # in the project's camera link.
    --json             Machine-readable output. A recording also stops when
                       stdin closes.
    -h, --help         Print this help.
    -V, --version      Print the version.

ENVIRONMENT:
    TOP_STUDIO_HELPER_LOG     Log filter, e.g. debug. [default: info]
    TOP_CAPTURE_CREDENTIAL    With --server instead of --code: a device the
                              project already has (used by the app).
";

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_args(args: &[&str], interactive: bool) -> Parsed {
        parse(args.iter().map(|s| s.to_string()), interactive)
    }

    #[test]
    fn a_bare_invocation_serves_from_a_pipe_and_helps_on_a_terminal() {
        assert_eq!(parse_args(&[], false).cli, Cli::Serve);
        assert_eq!(parse_args(&[], true).cli, Cli::Help);
    }

    #[test]
    fn grab_input_is_its_own_subcommand() {
        // Spawned from a pipe by the app; must not fall through to serve.
        assert_eq!(parse_args(&["grab-input"], false).cli, Cli::GrabInput);
    }

    #[test]
    fn remote_defaults_to_status_and_typos_never_start() {
        assert_eq!(parse_args(&["remote"], true).cli, Cli::RemoteStatus);
        assert_eq!(
            parse_args(&["remote", "sttart"], true).cli,
            Cli::RemoteStatus
        );
        assert_eq!(parse_args(&["remote", "start"], true).cli, Cli::RemoteStart);
    }

    #[test]
    fn recording_needs_a_device() {
        assert_eq!(parse_args(&["audio", "record"], true).cli, Cli::Help);
        assert_eq!(parse_args(&["audio", "monitor"], true).cli, Cli::Help);
        let parsed = parse_args(
            &["audio", "record", "--device", "XR18", "--channels=1=Vox,2"],
            true,
        );
        assert_eq!(parsed.cli, Cli::AudioRecord);
        assert_eq!(parsed.options.device.as_deref(), Some("XR18"));
        assert_eq!(parsed.options.channels.as_deref(), Some("1=Vox,2"));
        for (flag, value) in [("--duration", "1h"), ("--code", "abc")] {
            let args = ["audio", "record", "--device", "XR18", flag, value];
            assert_eq!(parse_args(&args, true).cli, Cli::Help);
        }
    }

    #[test]
    fn connect_needs_a_peer() {
        assert_eq!(
            parse_args(&["remote", "connect", "abc", "--port", "4000"], true).cli,
            Cli::RemoteConnect("abc".into())
        );
        assert_eq!(parse_args(&["remote", "connect"], true).cli, Cli::Help);
    }

    #[test]
    fn options_take_inline_and_separate_values() {
        let parsed = parse_args(&["--root", "/r", "--port=4000", "serve"], false);
        assert_eq!(parsed.options.root, Some(PathBuf::from("/r")));
        assert_eq!(parsed.options.port, Some(4000));
        assert_eq!(parsed.cli, Cli::Serve);
    }
}
