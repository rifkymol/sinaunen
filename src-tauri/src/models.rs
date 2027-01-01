//! Which models the learner can choose. Each program is asked itself, without sending a prompt.

use crate::{
    ai::{command, Ai, Fail, EFFORTS},
    usage::{ask_codex, listen},
};
use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, PartialEq, Serialize)]
pub struct Model {
    pub id: String,
    pub name: String,
    /// Only the efforts Sinaunen knows. Codex has one that starts more AIs, and that would use up a plan.
    pub efforts: Vec<String>,
    /// Empty when the program doesn't say.
    pub default_effort: String,
    pub is_default: bool,
}

fn efforts<'a>(all: impl Iterator<Item = &'a Value>) -> Vec<String> {
    all.filter_map(Value::as_str).filter(|e| EFFORTS.contains(e)).map(String::from).collect()
}

fn from_codex(reply: &Value) -> Option<Vec<Model>> {
    if reply["id"] != 2 {
        return None;
    }
    let models = reply["result"]["data"].as_array().into_iter().flatten().filter(|m| m["hidden"] != true);
    let model = |m: &Value| {
        let id = m["model"].as_str()?;
        Some(Model {
            id: id.into(),
            name: m["displayName"].as_str().unwrap_or(id).into(),
            efforts: efforts(m["supportedReasoningEfforts"].as_array().into_iter().flatten().map(|e| &e["reasoningEffort"])),
            default_effort: m["defaultReasoningEffort"].as_str().filter(|e| EFFORTS.contains(e)).unwrap_or_default().into(),
            is_default: m["isDefault"] == true,
        })
    };
    Some(models.filter_map(model).collect())
}

/// Claude Code lists short names such as "opus", which always mean the newest one.
fn from_claude(reply: &Value) -> Option<Vec<Model>> {
    if reply["type"] != "control_response" {
        return None;
    }
    let all: Vec<&Value> = reply["response"]["response"]["models"].as_array().into_iter().flatten().collect();
    let default = all.iter().find(|m| m["value"] == "default").and_then(|m| m["resolvedModel"].as_str());
    let model = |m: &&Value| {
        let id = m["value"].as_str().filter(|id| *id != "default")?;
        let short = m["displayName"].as_str().unwrap_or(id);
        // The description starts with the full name: "Opus 5.6 · For complex work".
        let full = m["description"].as_str().and_then(|d| d.split_once(" · ")).map(|(name, _)| name);
        Some(Model {
            id: id.into(),
            name: full.filter(|name| name.starts_with(short)).unwrap_or(short).into(),
            efforts: efforts(m["supportedEffortLevels"].as_array().into_iter().flatten()),
            default_effort: String::new(),
            is_default: default.is_some() && m["resolvedModel"].as_str() == default,
        })
    };
    Some(all.iter().filter_map(model).collect())
}

pub fn list(name: &str) -> Result<Vec<Model>, Fail> {
    let ai = Ai::plain(name)?;
    let mut cmd = command(name).ok_or_else(|| ai.missing())?;
    let found = if name == "claude" {
        cmd.args(["-p", "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence"]);
        cmd.args(["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]);
        let hello = json!({ "type": "control_request", "request_id": "1", "request": { "subtype": "initialize" } });
        listen(cmd, Some(&format!("{hello}\n")), from_claude)?
    } else {
        ask_codex(cmd, json!({ "id": 2, "method": "model/list", "params": {} }), from_codex)?
    };
    found
        .filter(|models| !models.is_empty())
        .ok_or_else(|| Fail::new("other", format!("{} didn't say which models it has.", ai.title())))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codex_models_keep_only_what_we_can_use() {
        let efforts = json!([{ "reasoningEffort": "low" }, { "reasoningEffort": "xhigh" }, { "reasoningEffort": "ultra" }]);
        let reply = json!({ "id": 2, "result": { "data": [
            { "model": "gpt-a", "displayName": "GPT-A", "isDefault": true, "defaultReasoningEffort": "low", "supportedReasoningEfforts": efforts },
            { "model": "gpt-b", "hidden": true },
            { "displayName": "No id" },
        ] } });
        let models = from_codex(&reply).unwrap();
        assert_eq!(models.len(), 1);
        assert_eq!((models[0].id.as_str(), models[0].name.as_str(), models[0].is_default), ("gpt-a", "GPT-A", true));
        assert_eq!((models[0].efforts.join(" "), models[0].default_effort.as_str()), ("low xhigh".into(), "low"));
        assert_eq!(from_codex(&json!({ "id": 1, "result": {} })), None);
        assert_eq!(from_codex(&json!({ "id": 2, "error": { "message": "no" } })), Some(vec![]));
    }

    #[test]
    fn claude_models_show_their_full_name() {
        let one = |value: &str, short: &str, about: &str, model: &str| json!({ "value": value, "displayName": short, "description": about, "resolvedModel": model, "supportedEffortLevels": ["low", "max"] });
        let models = json!([
            one("default", "Default (recommended)", "Opus 5.6 · For complex work", "claude-opus-5-6"),
            one("opus", "Opus", "Opus 5.6 · For complex work", "claude-opus-5-6"),
            one("haiku", "Haiku", "Something else", "claude-haiku-5-5"),
        ]);
        let found = from_claude(&json!({ "type": "control_response", "response": { "response": { "models": models } } })).unwrap();
        let short: Vec<_> = found.iter().map(|m| (m.id.as_str(), m.name.as_str(), m.is_default)).collect();
        assert_eq!(short, [("opus", "Opus 5.6", true), ("haiku", "Haiku", false)]);
        assert_eq!(from_claude(&json!({ "type": "system" })), None);
    }
}
