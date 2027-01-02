//! Runs the learner's own Claude Code or Codex. We never read, store or pass on their sign-in.

use base64::{prelude::BASE64_STANDARD, Engine};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    env,
    ffi::OsString,
    fs,
    io::{Read, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

pub const EFFORTS: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Ai {
    /// "codex" or "claude"
    pub name: String,
    /// Empty means the AI's own default.
    pub model: String,
    pub effort: String,
}

impl Ai {
    /// The program with its own settings.
    pub fn plain(name: &str) -> Result<Self, Fail> {
        let ai = Self {
            name: name.into(),
            model: String::new(),
            effort: String::new(),
        };
        ai.valid().then_some(ai).ok_or_else(|| Fail::new("other", "Unknown AI"))
    }

    pub fn missing(&self) -> Fail {
        Fail::new("missing", format!("The {} CLI isn't installed on this computer.", self.title()))
    }

    pub fn title(&self) -> &'static str {
        if self.name == "claude" {
            "Claude Code"
        } else {
            "Codex"
        }
    }

    /// Shown in the history, so different results can be traced to a model.
    pub fn label(&self) -> String {
        let model = if self.model.is_empty() { "default model" } else { &self.model };
        let effort = if self.effort.is_empty() { "default" } else { &self.effort };
        format!("{}, {model}, {effort} effort", self.title())
    }

    /// Settings end up on a command line, so only known values are accepted.
    pub fn valid(&self) -> bool {
        let word = |s: &str| s.len() < 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c)) && !s.starts_with('-');
        let effort = self.effort.is_empty() || EFFORTS.contains(&self.effort.as_str());
        ["codex", "claude"].contains(&self.name.as_str()) && word(&self.model) && effort
    }
}

/// An error the screen can explain. `kind` is one of: limit, signed_out, missing, slow, cancelled, other.
#[derive(Debug, Clone, Serialize)]
pub struct Fail {
    pub kind: &'static str,
    pub message: String,
}

impl Fail {
    pub fn new(kind: &'static str, message: impl Into<String>) -> Self {
        Self { kind, message: message.into() }
    }
}

impl<E: std::error::Error> From<E> for Fail {
    fn from(e: E) -> Self {
        Self::new("other", e.to_string())
    }
}

/// Apps opened from a dock or start menu often get a short PATH, so the usual places are added.
fn search_path() -> OsString {
    let mut dirs: Vec<PathBuf> = env::var_os("PATH").map(|p| env::split_paths(&p).collect()).unwrap_or_default();
    if let Some(home) = env::home_dir() {
        dirs.extend([".local/bin", ".npm-global/bin", ".bun/bin", ".volta/bin"].map(|d| home.join(d)));
        // nvm keeps programs in a folder for each version of Node.js.
        let versions = fs::read_dir(home.join(".nvm/versions/node")).into_iter().flatten().flatten();
        dirs.extend(versions.map(|v| v.path().join("bin")));
    }
    if cfg!(unix) {
        dirs.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    }
    env::join_paths(dirs).unwrap_or_default()
}

pub fn command(name: &str) -> Option<Command> {
    let path = search_path();
    let program = which::which_in(name, Some(&path), env::temp_dir()).ok()?;
    let mut cmd = Command::new(program);
    cmd.env("PATH", path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    Some(cmd)
}

/// Stops a program and everything it started. On Windows a program from npm runs inside another one,
/// and stopping only the outer one would leave the AI working and using up the learner's limit.
pub fn end(child: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let id = child.id().to_string();
        let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &id]).creation_flags(0x0800_0000).output();
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// Runs a program to the end, or stops it when it takes too long or the learner cancels.
fn run(mut cmd: Command, input: &str, stop: &AtomicBool, limit: Duration) -> Result<(bool, String, String), Fail> {
    let mut child = cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let (mut stdin, stdout, stderr) = (child.stdin.take().unwrap(), child.stdout.take().unwrap(), child.stderr.take().unwrap());
    let input = input.to_owned();
    // A program that stops early closes its input. Its own error message says why.
    thread::spawn(move || stdin.write_all(input.as_bytes()));
    let read = |mut from: Box<dyn Read + Send>| {
        thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = from.read_to_end(&mut bytes);
            String::from_utf8_lossy(&bytes).into_owned()
        })
    };
    let (out, err) = (read(Box::new(stdout)), read(Box::new(stderr)));
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        let cancelled = stop.load(Ordering::Relaxed);
        if cancelled || started.elapsed() > limit {
            end(&mut child);
            return Err(if cancelled {
                Fail::new("cancelled", "Stopped")
            } else {
                Fail::new("slow", "It took too long to answer.")
            });
        }
        thread::sleep(Duration::from_millis(80));
    };
    Ok((status.success(), out.join().unwrap_or_default(), err.join().unwrap_or_default()))
}

/// What a Codex feature's name contains when it lets the AI do more than answer.
const REACH: [&str; 11] = [
    "shell",
    "exec",
    "apps",
    "app_browser",
    "browser",
    "computer",
    "plugin",
    "hook",
    "agent",
    "mcp",
    "image_gen",
];

/// The settings that take Codex's tools away. `list` is what `codex features list` prints: a name, its stage, and if it is on.
/// Codex refuses a name it doesn't know, so only names from its own list are used. The list also follows the learner's
/// settings, which we don't use, so a feature is turned off even when it says it already is.
fn without_tools(list: &str) -> Vec<String> {
    let names = list.lines().filter(|l| !l.contains(" removed ")).filter_map(|l| l.split_whitespace().next());
    let reach = names.filter(|n| *n == "view_image" || REACH.iter().any(|r| n.contains(r)));
    let mut off: Vec<String> = reach.flat_map(|n| ["--disable".into(), n.to_string()]).collect();
    if !off.is_empty() {
        off.extend(["-c".into(), "web_search=\"disabled\"".into()]);
    }
    off
}

/// Asks this version of Codex which features it has, once. Without an answer nothing is sent to it.
fn codex_without_tools(stop: &AtomicBool) -> Result<&'static [String], Fail> {
    static OFF: OnceLock<Vec<String>> = OnceLock::new();
    if let Some(off) = OFF.get() {
        return Ok(off);
    }
    let mut cmd = command("codex").ok_or_else(|| Fail::new("missing", "The Codex CLI isn't installed on this computer."))?;
    cmd.args(["features", "list"]).current_dir(env::temp_dir());
    let (ok, list, _) = run(cmd, "", stop, Duration::from_secs(20))?;
    let off = without_tools(&list);
    if !ok || off.is_empty() {
        return Err(Fail::new(
            "other",
            "Update the Codex CLI first. Sinaunen can't turn off its tools in this version.",
        ));
    }
    Ok(OFF.get_or_init(|| off))
}

/// Turns a program's own error text into something the screen can explain.
fn explain(ai: &Ai, text: &str) -> Fail {
    let low = text.to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| low.contains(w));
    if has(&["usage limit", "rate limit", "rate_limit", "limit reached", "hit your limit", "out of credits"]) {
        return Fail::new("limit", format!("{} has reached its limit.", ai.title()));
    }
    if has(&[
        "not logged in",
        "please run /login",
        "login required",
        "401",
        "unauthorized",
        "not authenticated",
        "invalid api key",
    ]) {
        return Fail::new("signed_out", format!("Sign in to {} first.", ai.title()));
    }
    let last: String = text
        .trim()
        .lines()
        .rev()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("No message")
        .chars()
        .take(300)
        .collect();
    Fail::new("other", last)
}

/// Claude Code takes a picture only as a message in JSON.
fn with_picture(input: &str, jpeg: &[u8]) -> String {
    let source = json!({ "type": "base64", "media_type": "image/jpeg", "data": BASE64_STANDARD.encode(jpeg) });
    let content = json!([{ "type": "image", "source": source }, { "type": "text", "text": input }]);
    json!({ "type": "user", "message": { "role": "user", "content": content } }).to_string() + "\n"
}

pub fn ask<T: DeserializeOwned>(ai: &Ai, rules: &str, schema: &str, input: &str, stop: &AtomicBool, limit: Duration) -> Result<T, Fail> {
    ask_about(ai, rules, schema, input, None, stop, limit)
}

/// Asks one question, with or without a picture, and returns the answer in the shape of `schema`.
/// The AI works in an empty folder. Claude Code gets no tools. Codex gets them turned off, and runs in its read-only sandbox too.
pub fn ask_about<T: DeserializeOwned>(
    ai: &Ai,
    rules: &str,
    schema: &str,
    input: &str,
    jpeg: Option<&[u8]>,
    stop: &AtomicBool,
    limit: Duration,
) -> Result<T, Fail> {
    if !ai.valid() {
        return Err(Fail::new("other", "Choose an AI in Settings first."));
    }
    let mut cmd = command(&ai.name).ok_or_else(|| ai.missing())?;
    let dir = tempfile::Builder::new().prefix("sinaunen-").tempdir()?;
    cmd.current_dir(dir.path());
    let schema: Value = serde_json::from_str(schema)?;
    let odd = || Fail::new("other", format!("{} sent an answer Sinaunen couldn't read.", ai.title()));

    if ai.name == "claude" {
        let rules_file = dir.path().join("rules.md");
        fs::write(&rules_file, rules)?;
        cmd.args([
            "-p",
            "--tools",
            "",
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--disable-slash-commands",
            "--no-session-persistence",
        ]);
        match jpeg {
            Some(_) => cmd.args(["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]),
            None => cmd.args(["--output-format", "json"]),
        };
        cmd.args(["--json-schema", &schema.to_string()]);
        cmd.arg("--system-prompt-file").arg(rules_file);
        if !ai.model.is_empty() {
            cmd.args(["--model", &ai.model]);
        }
        if !ai.effort.is_empty() {
            cmd.args(["--effort", &ai.effort]);
        }
        let (_, out, err) = match jpeg {
            Some(jpeg) => run(cmd, &with_picture(input, jpeg), stop, limit)?,
            None => run(cmd, input, stop, limit)?,
        };
        // With a picture it reports every step on its own line. The result is the last one.
        let last = if jpeg.is_some() {
            out.trim().lines().last().unwrap_or_default()
        } else {
            out.trim()
        };
        let Ok(mut reply) = serde_json::from_str::<Value>(last) else {
            return Err(explain(ai, if err.trim().is_empty() { &out } else { &err }));
        };
        if reply["is_error"] == true {
            return Err(explain(ai, reply["result"].as_str().unwrap_or_default()));
        }
        return serde_json::from_value(reply["structured_output"].take()).map_err(|_| odd());
    }

    let (schema_file, answer) = (dir.path().join("schema.json"), dir.path().join("answer.json"));
    fs::write(&schema_file, schema.to_string())?;
    cmd.args(["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "-s", "read-only"]);
    cmd.args(codex_without_tools(stop)?);
    cmd.arg("--output-schema").arg(schema_file).arg("-o").arg(&answer);
    if !ai.model.is_empty() {
        cmd.args(["-m", &ai.model]);
    }
    if !ai.effort.is_empty() {
        cmd.args(["-c", &format!("model_reasoning_effort={}", ai.effort)]);
    }
    if let Some(jpeg) = jpeg {
        let file = dir.path().join("page.jpg");
        fs::write(&file, jpeg)?;
        cmd.arg("-i").arg(file);
    }
    cmd.args(["--", "-"]);
    let (ok, out, err) = run(cmd, &format!("{rules}\n\n{input}"), stop, limit)?;
    if !ok {
        return Err(explain(ai, if err.trim().is_empty() { &out } else { &err }));
    }
    serde_json::from_str(&fs::read_to_string(answer).map_err(|_| odd())?).map_err(|_| odd())
}

#[derive(Debug, Serialize)]
pub struct Found {
    pub name: &'static str,
    pub installed: bool,
    pub signed_in: bool,
}

/// Asks each program itself whether it is signed in. Only its yes or no is used.
pub fn find() -> Vec<Found> {
    let check = |name: &'static str, args: &'static [&'static str]| {
        thread::spawn(move || {
            let Some(mut cmd) = command(name) else {
                return Found {
                    name,
                    installed: false,
                    signed_in: false,
                };
            };
            cmd.args(args).current_dir(env::temp_dir());
            let signed_in = match run(cmd, "", &AtomicBool::new(false), Duration::from_secs(20)) {
                Ok((ok, out, _)) => ok && !out.replace(' ', "").contains("\"loggedIn\":false"),
                Err(_) => false,
            };
            Found {
                name,
                installed: true,
                signed_in,
            }
        })
    };
    let jobs = [check("codex", &["login", "status"]), check("claude", &["auth", "status"])];
    jobs.into_iter().filter_map(|j| j.join().ok()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ai(name: &str, model: &str, effort: &str) -> Ai {
        Ai {
            name: name.into(),
            model: model.into(),
            effort: effort.into(),
        }
    }

    #[test]
    fn only_known_settings_reach_the_command_line() {
        assert!(ai("codex", "", "low").valid());
        assert!(ai("claude", "claude-sonnet-5-6", "").valid());
        assert!(!ai("sh", "", "").valid());
        assert!(!ai("codex", "--dangerous", "").valid());
        assert!(!ai("codex", "a b", "").valid());
        assert!(!ai("codex", "", "extreme").valid());
    }

    #[test]
    fn codex_gets_no_tools_from_the_computer_or_connected_apps() {
        let list = "apps                 stable             true\nshell_tool           stable             true\nbrowser_use          stable             false\nfast_mode            stable             true\nplugin_hooks         removed            false\nview_image           stable             true\n";
        let off = without_tools(list).join(" ");
        for name in ["apps", "shell_tool", "browser_use", "view_image"] {
            assert!(off.contains(&format!("--disable {name} ")), "{name}");
        }
        assert!(off.contains("web_search=\"disabled\""));
        assert!(!off.contains("fast_mode") && !off.contains("plugin_hooks"));
        assert!(without_tools("error: unrecognized subcommand").is_empty());
    }

    #[test]
    fn errors_are_sorted_by_what_the_learner_can_do() {
        let codex = ai("codex", "", "");
        assert_eq!(explain(&codex, "You've hit your usage limit. Try again at 4 PM").kind, "limit");
        assert_eq!(explain(&codex, "Error: Not logged in").kind, "signed_out");
        assert_eq!(explain(&codex, "first\nsomething broke\n").message, "something broke");
    }
}
