//! The final exam: which ideas it asks about, its questions, and how the answers are marked.

use crate::{
    ai::{ask, Ai, Fail},
    rules::plain,
};
use serde::Deserialize;
use std::{
    collections::{hash_map::RandomState, HashMap, HashSet},
    hash::BuildHasher,
    sync::atomic::AtomicBool,
    time::Duration,
};

const LIMIT: Duration = Duration::from_secs(5 * 60);
/// Enough to understand one page. It keeps the request small when a page is unusually full.
const PAGE_CHARS: usize = 4_000;

/// Three questions for each chapter, within reason.
pub fn size(chapters: usize) -> usize {
    (chapters * 3).clamp(6, 15)
}

/// How many answers must be right: 70%, rounded up.
pub fn need(questions: usize) -> usize {
    (questions * 7).div_ceil(10)
}

/// A key idea that a question can be about.
#[derive(Debug, Clone)]
pub struct Topic {
    pub idea_id: i64,
    pub chapter_id: i64,
    pub idea: String,
    pub required: bool,
    pub page: u32,
    pub text: String,
    /// How often earlier exams asked about it.
    pub asked: u32,
    /// The last exam had a question about it that was answered wrong.
    pub missed: bool,
}

pub struct NewQuestion {
    pub topic: Topic,
    pub kind: String,
    pub question: String,
    /// The answers to choose from, already shuffled. Empty for written answers.
    pub options: Vec<String>,
    pub answer: String,
}

/// A written answer to be marked.
pub struct Reply {
    pub id: i64,
    pub question: String,
    pub expected: String,
    pub reply: String,
    pub page: u32,
    pub text: String,
}

/// Spreads the questions over the chapters. Chapters and ideas that went wrong before come first,
/// then those that were asked least. Ties keep the order of `topics`, which the caller shuffles.
pub fn choose(topics: Vec<Topic>) -> Vec<Topic> {
    let mut chapters: Vec<Vec<Topic>> = Vec::new();
    for t in topics {
        match chapters.iter_mut().find(|c| c[0].chapter_id == t.chapter_id) {
            Some(c) => c.push(t),
            None => chapters.push(vec![t]),
        }
    }
    let size = size(chapters.len());
    for c in &mut chapters {
        c.sort_by_key(|t| (!t.missed, t.asked, !t.required));
    }
    chapters.sort_by_key(|c| (!c[0].missed, c.iter().map(|t| t.asked).sum::<u32>()));
    let rounds = chapters.iter().map(Vec::len).max().unwrap_or(0);
    (0..rounds)
        .flat_map(|i| chapters.iter().filter_map(move |c| c.get(i)))
        .take(size)
        .cloned()
        .collect()
}

#[derive(Deserialize)]
struct Draft {
    questions: Vec<DraftQuestion>,
}

#[derive(Deserialize)]
struct DraftQuestion {
    id: String,
    kind: String,
    question: String,
    answer: String,
    wrong: Vec<String>,
}

#[derive(Deserialize)]
struct Marks {
    results: Vec<Mark>,
}

#[derive(Deserialize)]
struct Mark {
    id: String,
    right: bool,
}

/// Every page once, with its number.
fn material<'a>(pages: impl Iterator<Item = (u32, &'a str)>) -> String {
    let mut seen = HashSet::new();
    pages
        .filter(|p| seen.insert(p.0))
        .map(|(n, text)| format!("[Page {n}]\n{}\n", text.chars().take(PAGE_CHARS).collect::<String>()))
        .collect()
}

/// A question is only used when it belongs to one of the topics, is new, and can be answered.
fn accept(draft: DraftQuestion, topics: &[Topic], asked: &HashSet<String>) -> Option<NewQuestion> {
    let topic = topics.iter().find(|t| t.idea_id.to_string() == draft.id)?.clone();
    let (question, answer) = (draft.question.trim().to_owned(), draft.answer.trim().to_owned());
    if question.is_empty() || answer.is_empty() || asked.contains(&plain(&question)) {
        return None;
    }
    let mut options = Vec::new();
    match draft.kind.as_str() {
        "short" | "explain" => {}
        "choice" => {
            options = draft.wrong.iter().map(|w| w.trim().to_owned()).chain([answer.clone()]).collect();
            let different: HashSet<String> = options.iter().map(|o| o.to_lowercase()).collect();
            if options.len() != 4 || different.len() != 4 || different.contains("") {
                return None;
            }
            let order = RandomState::new();
            options.sort_by_key(|o| order.hash_one(o));
        }
        _ => return None,
    }
    Some(NewQuestion {
        topic,
        kind: draft.kind,
        question,
        options,
        answer,
    })
}

pub fn write(ai: &Ai, topics: &[Topic], asked: &[String], stop: &AtomicBool) -> Result<Vec<NewQuestion>, Fail> {
    let old: HashSet<String> = asked.iter().map(|q| plain(q)).collect();
    let mut done: HashMap<i64, NewQuestion> = HashMap::new();
    // The second round only asks for the questions that are still missing.
    for _ in 0..2 {
        let open: Vec<Topic> = topics.iter().filter(|t| !done.contains_key(&t.idea_id)).cloned().collect();
        if open.is_empty() {
            break;
        }
        let list: Vec<_> = open
            .iter()
            .map(|t| serde_json::json!({ "id": t.idea_id.to_string(), "idea": t.idea, "page": t.page }))
            .collect();
        let input = format!(
            "<material>\n{}</material>\n<key_ideas>\n{}\n</key_ideas>\n<already_asked>\n{}\n</already_asked>",
            material(open.iter().map(|t| (t.page, t.text.as_str()))),
            serde_json::to_string(&list)?,
            serde_json::to_string(asked)?,
        );
        let reply: Draft = ask(
            ai,
            include_str!("../prompts/exam.md"),
            include_str!("../prompts/exam.schema.json"),
            &input,
            stop,
            LIMIT,
        )?;
        for q in reply.questions.into_iter().filter_map(|q| accept(q, &open, &old)) {
            done.entry(q.topic.idea_id).or_insert(q);
        }
    }
    if done.len() * 3 < topics.len() * 2 || done.is_empty() {
        return Err(Fail::new("other", "The exam couldn't be written. Try again."));
    }
    // Mixed, so the order doesn't give away the chapter.
    let (order, mut list) = (RandomState::new(), done.into_values().collect::<Vec<_>>());
    list.sort_by_key(|q| order.hash_one(q.topic.idea_id));
    Ok(list)
}

/// Marks written answers. Returns the ids that are right.
pub fn mark(ai: &Ai, replies: &[&Reply], stop: &AtomicBool) -> Result<HashSet<i64>, Fail> {
    if replies.is_empty() {
        return Ok(HashSet::new());
    }
    let list: Vec<_> = replies
        .iter()
        .map(|r| serde_json::json!({ "id": r.id.to_string(), "question": r.question, "expected": r.expected, "reply": r.reply, "page": r.page }))
        .collect();
    let input = format!(
        "<material>\n{}</material>\n<answers>\n{}\n</answers>",
        material(replies.iter().map(|r| (r.page, r.text.as_str()))),
        serde_json::to_string(&list)?,
    );
    let reply: Marks = ask(
        ai,
        include_str!("../prompts/exam-grade.md"),
        include_str!("../prompts/exam-grade.schema.json"),
        &input,
        stop,
        LIMIT,
    )?;
    let marks: HashMap<String, bool> = reply.results.into_iter().map(|m| (m.id, m.right)).collect();
    if replies.iter().any(|r| !marks.contains_key(&r.id.to_string())) {
        return Err(Fail::new("other", "The check came back incomplete. Try again."));
    }
    Ok(replies.iter().filter(|r| marks[&r.id.to_string()]).map(|r| r.id).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn topic(idea_id: i64, chapter_id: i64) -> Topic {
        Topic {
            idea_id,
            chapter_id,
            idea: String::new(),
            required: true,
            page: 1,
            text: String::new(),
            asked: 0,
            missed: false,
        }
    }

    fn ids(list: &[Topic]) -> Vec<i64> {
        list.iter().map(|t| t.idea_id).collect()
    }

    #[test]
    fn seventy_percent_is_enough() {
        assert_eq!([6, 9, 10, 15].map(need), [5, 7, 7, 11]);
        assert_eq!([1, 2, 3, 5, 14, 40].map(size), [6, 6, 9, 15, 15, 15]);
    }

    #[test]
    fn every_chapter_gets_a_turn_before_any_gets_two() {
        let topics = (0..40).map(|i| topic(i, i / 4)).collect();
        let picked = choose(topics);
        assert_eq!(picked.len(), 15);
        let first: HashSet<i64> = picked[..10].iter().map(|t| t.chapter_id).collect();
        assert_eq!(first.len(), 10);
    }

    #[test]
    fn missed_ideas_come_first_then_the_least_asked() {
        let mut topics: Vec<Topic> = (0..40).map(|i| topic(i, i / 2)).collect();
        topics[39].missed = true;
        topics[0].asked = 1;
        let picked = choose(topics);
        assert_eq!(picked[0].idea_id, 39);
        // 20 chapters and 15 questions: the chapter that was asked before waits for a next exam.
        assert!(picked.iter().all(|t| t.chapter_id != 0));

        let mut two = vec![topic(1, 1), topic(2, 1), topic(3, 1)];
        two[0].asked = 2;
        two[1].required = false;
        assert_eq!(ids(&choose(two)), [3, 2, 1]);
    }

    #[test]
    fn broken_or_repeated_questions_are_left_out() {
        let draft = |id: &str, kind: &str, question: &str, wrong: &[&str]| DraftQuestion {
            id: id.into(),
            kind: kind.into(),
            question: question.into(),
            answer: "Yes".into(),
            wrong: wrong.iter().map(|w| w.to_string()).collect(),
        };
        let (topics, asked) = ([topic(1, 1)], HashSet::from([plain("Old question?")]));
        let ok = |d| accept(d, &topics, &asked);
        let good = ok(draft("1", "choice", "New?", &["No", "Maybe", "Never"])).unwrap();
        assert_eq!(good.options.len(), 4);
        assert!(good.options.contains(&good.answer));
        assert!(ok(draft("1", "short", "New?", &[])).unwrap().options.is_empty());
        assert!(ok(draft("1", "choice", "New?", &["No", "yes", "Never"])).is_none());
        assert!(ok(draft("1", "choice", "New?", &["No"])).is_none());
        assert!(ok(draft("2", "short", "New?", &[])).is_none());
        assert!(ok(draft("1", "essay", "New?", &[])).is_none());
        assert!(ok(draft("1", "short", "old question", &[])).is_none());
    }
}
