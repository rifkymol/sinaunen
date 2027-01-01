//! How much of the learner's plan is left. Each program is asked itself, without sending a prompt.

use crate::ai::{command, end, Ai, Fail};
use chrono::DateTime;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    env,
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

const WEEK: i64 = 7 * 24 * 60;

#[derive(Debug, PartialEq, Serialize)]
pub struct Limit {
    /// How long one window lasts, such as 300 for five hours.
    pub minutes: i64,
    /// Percent of the plan, from 0 to 100.
    pub left: u8,
    /// Seconds since 1970.
    pub resets_at: Option<i64>,
    /// Set when the limit is only for one model.
    pub model: String,
}

fn limit(minutes: i64, used: f64, resets_at: Option<i64>, model: &str) -> Limit {
    let left = (100.0 - used).clamp(0.0, 100.0) as u8;
    Limit {
        minutes,
        left,
        resets_at,
        model: model.into(),
    }
}

/// Codex groups its limits. The group called "codex" is the plan itself, the others are for one model.
fn from_codex(reply: &Value) -> Option<Vec<Limit>> {
    if reply["id"] != 2 {
        return None;
    }
    let result = &reply["result"];
    let mut groups: Vec<&Value> = match result["rateLimitsByLimitId"].as_object() {
        Some(all) if !all.is_empty() => all.values().collect(),
        _ => vec![&result["rateLimits"]],
    };
    groups.sort_by_key(|g| g["limitId"] != "codex");
    let windows = groups.iter().flat_map(|g| [(g, &g["primary"]), (g, &g["secondary"])]);
    let limits = windows.filter_map(|(group, w)| {
        let plan = groups.len() == 1 || group["limitId"] == "codex";
        let model = if plan {
            ""
        } else {
            group["limitName"].as_str().or(group["limitId"].as_str())?
        };
        Some(limit(
            w["windowDurationMins"].as_i64()?,
            w["usedPercent"].as_f64()?,
            w["resetsAt"].as_i64(),
            model,
        ))
    });
    Some(limits.collect())
}

/// Claude Code marks this report as experimental. Anything we don't know is left out, never guessed.
fn from_claude(line: &Value) -> Option<Vec<Limit>> {
    let report = line.get("usage_report")?;
    let limits = report["rate_limits"]["limits"].as_array().into_iter().flatten().filter_map(|l| {
        let minutes = match l["group"].as_str()? {
            "session" => 300,
            "weekly" => WEEK,
            _ => return None,
        };
        let model = match &l["scope"] {
            Value::Null => "",
            scope => scope["model"]["display_name"].as_str()?,
        };
        let resets_at = l["resets_at"]
            .as_str()
            .and_then(|t| DateTime::parse_from_rfc3339(t).ok())
            .map(|t| t.timestamp());
        Some(limit(minutes, l["percent"].as_f64()?, resets_at, model))
    });
    Some(limits.collect())
}

/// Starts a program and waits for the one line we need.
fn listen(mut cmd: Command, input: Option<&str>, pick: fn(&Value) -> Option<Vec<Limit>>) -> Result<Option<Vec<Limit>>, Fail> {
    let stdin = if input.is_some() { Stdio::piped() } else { Stdio::null() };
    let mut child = cmd
        .current_dir(env::temp_dir())
        .stdin(stdin)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let (send, lines_read) = mpsc::channel();
    thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            if let Ok(line) = serde_json::from_str::<Value>(&line) {
                let _ = send.send(line);
            }
        }
    });
    // Codex stops as soon as its input closes, so the input stays open until the answer is here.
    let mut stdin = child.stdin.take();
    if let (Some(to), Some(input)) = (stdin.as_mut(), input) {
        let _ = to.write_all(input.as_bytes());
    }
    let until = Instant::now() + Duration::from_secs(40);
    let found = loop {
        match lines_read.recv_timeout(until.saturating_duration_since(Instant::now())) {
            Ok(line) => {
                if let Some(limits) = pick(&line) {
                    break Some(limits);
                }
            }
            Err(_) => break None,
        }
    };
    drop(stdin);
    thread::spawn(move || {
        let until = Instant::now() + Duration::from_secs(5);
        while matches!(child.try_wait(), Ok(None)) {
            if Instant::now() > until {
                return end(&mut child);
            }
            thread::sleep(Duration::from_millis(100));
        }
    });
    Ok(found)
}

pub fn read(name: &str) -> Result<Vec<Limit>, Fail> {
    let ai = Ai {
        name: name.into(),
        model: String::new(),
        effort: String::new(),
    };
    if !ai.valid() {
        return Err(Fail::new("other", "Unknown AI"));
    }
    let mut cmd = command(name).ok_or_else(|| Fail::new("missing", format!("The {} CLI isn't installed on this computer.", ai.title())))?;
    let found = if name == "claude" {
        cmd.args([
            "-p",
            "/usage",
            "--tools",
            "",
            "--strict-mcp-config",
            "--setting-sources",
            "",
            "--no-session-persistence",
        ]);
        // If a version doesn't know /usage and takes it for a question, the smallest model answers.
        cmd.args(["--model", "haiku", "--output-format", "stream-json", "--verbose"]);
        listen(cmd, None, from_claude)?
    } else {
        cmd.arg("app-server");
        let hello = json!({ "id": 1, "method": "initialize", "params": { "clientInfo": { "name": "sinaunen", "title": "Sinaunen", "version": env!("CARGO_PKG_VERSION") } } });
        let input = [
            hello,
            json!({ "method": "initialized" }),
            json!({ "id": 2, "method": "account/rateLimits/read" }),
        ];
        listen(cmd, Some(&input.map(|m| m.to_string() + "\n").concat()), from_codex)?
    };
    found
        .filter(|limits| !limits.is_empty())
        .ok_or_else(|| Fail::new("other", format!("{} didn't say how much is left.", ai.title())))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codex_limits_are_what_is_left() {
        let window = |used, mins| json!({ "usedPercent": used, "windowDurationMins": mins, "resetsAt": 1000 });
        let plan = json!({ "limitId": "codex", "limitName": null, "primary": window(0, 300), "secondary": window(13, 10080) });
        let extra = json!({ "limitId": "a_model", "limitName": "Some model", "primary": window(120, 10080), "secondary": null });
        assert_eq!(from_codex(&json!({ "id": 1, "result": {} })), None);
        assert_eq!(from_codex(&json!({ "id": 2, "error": { "message": "not signed in" } })), Some(vec![]));
        let old = json!({ "id": 2, "result": { "rateLimits": plan, "rateLimitsByLimitId": null } });
        assert_eq!(from_codex(&old), Some(vec![limit(300, 0.0, Some(1000), ""), limit(WEEK, 13.0, Some(1000), "")]));
        let both = json!({ "id": 2, "result": { "rateLimits": plan, "rateLimitsByLimitId": { "a_model": extra, "codex": plan } } });
        let limits = from_codex(&both).unwrap();
        assert_eq!(
            limits.iter().map(|l| (l.left, l.model.as_str())).collect::<Vec<_>>(),
            [(100, ""), (87, ""), (0, "Some model")]
        );
    }

    #[test]
    fn claude_limits_skip_what_we_do_not_know() {
        let one =
            |group: &str, percent: Value, scope: Value| json!({ "group": group, "percent": percent, "resets_at": "1970-01-01T00:16:40+00:00", "scope": scope });
        let limits = json!([
            one("session", json!(2), Value::Null),
            one("weekly", json!(15.4), Value::Null),
            one("weekly", json!(0), json!({ "model": { "display_name": "Fable" } })),
            one("weekly", json!(50), json!({ "surface": "something new" })),
            one("monthly", json!(50), Value::Null),
            one("weekly", Value::Null, Value::Null),
        ]);
        let found = from_claude(&json!({ "usage_report": { "rate_limits": { "limits": limits } } }));
        assert_eq!(
            found,
            Some(vec![
                limit(300, 2.0, Some(1000), ""),
                limit(WEEK, 16.0, Some(1000), ""),
                limit(WEEK, 0.0, Some(1000), "Fable")
            ])
        );
        assert_eq!(from_claude(&json!({ "usage_report": { "rate_limits": null } })), Some(vec![]));
        assert_eq!(from_claude(&json!({ "type": "result" })), None);
    }
}
