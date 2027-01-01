//! The three questions we ask the AI, and how each answer is checked before it is used.

use crate::{
    ai::{ask, Ai, Fail},
    rules::{needs_work, passed, proven, quoted_in, Label, Status},
    store::{Idea, NewChapter, Verdict},
};
use serde::Deserialize;
use std::{sync::atomic::AtomicBool, time::Duration};

const MINUTE: Duration = Duration::from_secs(60);
/// About 100,000 tokens. Longer books are shortened per page for the outline only.
const OUTLINE_CHARS: usize = 400_000;

#[derive(Deserialize)]
struct Outline {
    course: String,
    chapters: Vec<OutlineChapter>,
}

#[derive(Deserialize)]
struct OutlineChapter {
    title: String,
    hook: String,
    first_page: i64,
    last_page: i64,
    minutes: i64,
}

#[derive(Deserialize)]
struct KeyIdeas {
    ideas: Vec<KeyIdea>,
    follow_up: String,
}

#[derive(Deserialize)]
struct KeyIdea {
    idea: String,
    required: bool,
    source_quote: String,
}

#[derive(Deserialize)]
struct Grade {
    results: Vec<Label>,
    term: String,
}

fn with_numbers<'a>(pages: impl Iterator<Item = (u32, &'a str)>) -> String {
    pages.map(|(n, text)| format!("[Page {n}]\n{text}\n")).collect()
}

/// Keeps chapters in order, inside the book, and free of overlaps.
fn tidy(chapters: Vec<OutlineChapter>, pages: usize, minutes: u32) -> Vec<NewChapter> {
    let mut next = 1;
    let mut list = Vec::new();
    for c in chapters {
        let (first, last) = (c.first_page.max(next), c.last_page.min(pages as i64));
        if first > last || c.title.trim().is_empty() {
            continue;
        }
        next = last + 1;
        list.push(NewChapter {
            title: c.title.trim().into(),
            hook: c.hook.trim().into(),
            first_page: first as u32,
            last_page: last as u32,
            minutes: c.minutes.clamp(5, i64::from(minutes.max(5))) as u32,
        });
    }
    list
}

pub fn outline(ai: &Ai, pages: &[String], minutes: u32, stop: &AtomicBool) -> Result<(String, Vec<NewChapter>), Fail> {
    let room = OUTLINE_CHARS / pages.len().max(1);
    let short: Vec<String> = pages.iter().map(|p| p.chars().take(room).collect()).collect();
    let material = with_numbers(short.iter().enumerate().map(|(i, p)| (i as u32 + 1, p.as_str())));
    let input = format!("<minutes_per_day>{minutes}</minutes_per_day>\n<material>\n{material}</material>");
    let reply: Outline = ask(
        ai,
        include_str!("../prompts/outline.md"),
        include_str!("../prompts/outline.schema.json"),
        &input,
        stop,
        6 * MINUTE,
    )?;
    let chapters = tidy(reply.chapters, pages.len(), minutes);
    if chapters.is_empty() {
        return Err(Fail::new("other", "No chapters were found in this file. Try again."));
    }
    Ok((reply.course.trim().into(), chapters))
}

/// Key ideas of a chapter as (idea, required, page), plus the question for copied answers.
type Ideas = (Vec<(String, bool, u32)>, String);

pub fn key_ideas(ai: &Ai, pages: &[(u32, String)], stop: &AtomicBool) -> Result<Ideas, Fail> {
    let whole = pages.iter().map(|p| p.1.as_str()).collect::<Vec<_>>().join("\n");
    let input = format!("<material>\n{whole}\n</material>");
    for _ in 0..2 {
        let reply: KeyIdeas = ask(
            ai,
            include_str!("../prompts/ideas.md"),
            include_str!("../prompts/ideas.schema.json"),
            &input,
            stop,
            3 * MINUTE,
        )?;
        // An idea that can't be traced back to the chapter is not used.
        let ideas: Vec<(String, bool, u32)> = reply
            .ideas
            .into_iter()
            .filter(|i| quoted_in(&i.source_quote, &whole))
            .map(|i| {
                let page = pages.iter().find(|p| quoted_in(&i.source_quote, &p.1)).or(pages.first()).map_or(1, |p| p.0);
                (i.idea, i.required, page)
            })
            .collect();
        if ideas.len() >= 2 && ideas.iter().any(|i| i.1) {
            return Ok((ideas, reply.follow_up));
        }
    }
    Err(Fail::new("other", "The key ideas of this chapter couldn't be read. Try again."))
}

fn grade_once(ai: &Ai, material: &str, ideas: &[Idea], text: &str, pointed: Option<&str>, stop: &AtomicBool) -> Result<(Vec<Verdict>, String), Fail> {
    let list: Vec<_> = ideas.iter().map(|i| serde_json::json!({ "id": i.id.to_string(), "idea": i.idea })).collect();
    let mut input = format!(
        "<material>\n{material}\n</material>\n<key_ideas>\n{}\n</key_ideas>\n<explanation>\n{text}\n</explanation>",
        serde_json::to_string(&list)?
    );
    if let Some(part) = pointed {
        input += &format!("\n<pointed>\n{part}\n</pointed>");
    }
    let reply: Grade = ask(
        ai,
        include_str!("../prompts/grade.md"),
        include_str!("../prompts/grade.schema.json"),
        &input,
        stop,
        3 * MINUTE,
    )?;
    let verdicts = ideas
        .iter()
        .map(|i| {
            let label = reply.results.iter().find(|r| r.id == i.id.to_string())?;
            let status = proven(label, text, material);
            let quote = if status == Status::Missing { String::new() } else { label.evidence.clone() };
            Some(Verdict {
                id: i.id,
                idea: i.idea.clone(),
                required: i.required,
                page: i.page,
                status,
                quote,
                hint: label.hint.clone(),
            })
        })
        .collect::<Option<Vec<_>>>()
        .ok_or_else(|| Fail::new("other", "The check came back incomplete. Try again."))?;
    let term = if quoted_in(&reply.term, text) { reply.term } else { String::new() };
    Ok((verdicts, term))
}

/// When two checks disagree, the one that favours the learner counts.
fn merge(first: &mut [Verdict], second: Vec<Verdict>) {
    for v in second {
        if let Some(old) = first.iter_mut().find(|o| o.id == v.id && v.status > o.status) {
            *old = v;
        }
    }
}

pub fn is_pass(results: &[Verdict]) -> bool {
    passed(&results.iter().map(|v| (v.required, v.status)).collect::<Vec<_>>())
}

pub fn grade(ai: &Ai, material: &str, ideas: &[Idea], text: &str, stop: &AtomicBool) -> Result<(Vec<Verdict>, String), Fail> {
    let (mut results, term) = grade_once(ai, material, ideas, text, None, stop)?;
    if !is_pass(&results) {
        // A second look at the ideas that failed, without showing the first result.
        let weak: Vec<Idea> = ideas
            .iter()
            .filter(|i| results.iter().any(|v| v.id == i.id && needs_work(v.required, v.status)))
            .cloned()
            .collect();
        merge(&mut results, grade_once(ai, material, &weak, text, None, stop)?.0);
    }
    Ok((results, term))
}

/// "I did explain this": looks again at one idea, with the sentence the learner pointed at.
pub fn look_again(ai: &Ai, material: &str, idea: &Idea, text: &str, sentence: &str, results: &mut [Verdict]) -> Result<(), Fail> {
    if !quoted_in(sentence, text) {
        return Err(Fail::new("other", "That sentence isn't in your explanation."));
    }
    let again = grade_once(ai, material, std::slice::from_ref(idea), text, Some(sentence), &AtomicBool::new(false))?.0;
    merge(results, again);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chapter(title: &str, first_page: i64, last_page: i64) -> OutlineChapter {
        OutlineChapter {
            title: title.into(),
            hook: String::new(),
            first_page,
            last_page,
            minutes: 500,
        }
    }

    #[test]
    fn a_messy_outline_becomes_a_clean_one() {
        let list = tidy(
            vec![
                chapter("A", 0, 3),
                chapter("B", 3, 6),
                chapter("Backwards", 9, 7),
                chapter(" ", 7, 7),
                chapter("C", 8, 99),
            ],
            10,
            45,
        );
        let pages: Vec<_> = list.iter().map(|c| (c.title.as_str(), c.first_page, c.last_page)).collect();
        assert_eq!(pages, [("A", 1, 3), ("B", 4, 6), ("C", 8, 10)]);
        assert_eq!(list[0].minutes, 45);
    }

    #[test]
    fn a_second_check_can_only_help() {
        let v = |id, status| Verdict {
            id,
            idea: String::new(),
            required: true,
            page: 1,
            status,
            quote: String::new(),
            hint: String::new(),
        };
        let mut first = vec![v(1, Status::Missing), v(2, Status::Partial)];
        merge(&mut first, vec![v(1, Status::Covered), v(2, Status::Wrong)]);
        assert_eq!(first.iter().map(|v| v.status).collect::<Vec<_>>(), [Status::Covered, Status::Partial]);
    }
}
