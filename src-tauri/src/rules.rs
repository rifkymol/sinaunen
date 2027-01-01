//! The AI only labels each key idea. Whether a chapter is passed is decided here.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// Ordered from worst to best, so `max` picks the result that favours the learner.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Wrong,
    Missing,
    Partial,
    Covered,
}

/// What the AI says about one key idea.
#[derive(Debug, Clone, Deserialize)]
pub struct Label {
    pub id: String,
    pub status: Status,
    pub evidence: String,
    pub source: String,
    pub hint: String,
}

/// Lowercase words separated by single spaces, so quotes survive different punctuation.
pub fn plain(text: &str) -> String {
    let lower = text.to_lowercase();
    let words: Vec<&str> = lower.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).collect();
    words.join(" ")
}

/// Models sometimes shorten a quote with "...", so every part is looked up on its own.
pub fn quoted_in(quote: &str, text: &str) -> bool {
    let text = format!(" {} ", plain(text));
    let parts: Vec<String> = quote.replace('…', "...").split("...").map(plain).filter(|p| !p.is_empty()).collect();
    !parts.is_empty() && parts.iter().all(|p| text.contains(&format!(" {p} ")))
}

/// A label without real evidence becomes `Missing`. `Wrong` also needs a real quote from the material.
pub fn proven(label: &Label, explanation: &str, material: &str) -> Status {
    let ok = match label.status {
        Status::Missing => true,
        Status::Wrong => quoted_in(&label.evidence, explanation) && quoted_in(&label.source, material),
        _ => quoted_in(&label.evidence, explanation),
    };
    if ok {
        label.status
    } else {
        Status::Missing
    }
}

/// Passed: nothing wrong, every required idea at least touched, and 70% of them fully covered.
/// Each item is (required, status).
pub fn passed(ideas: &[(bool, Status)]) -> bool {
    let required: Vec<Status> = ideas.iter().filter(|i| i.0).map(|i| i.1).collect();
    let covered = required.iter().filter(|s| **s == Status::Covered).count();
    !required.is_empty() && !ideas.iter().any(|i| i.1 == Status::Wrong) && !required.contains(&Status::Missing) && covered * 10 >= required.len() * 7
}

/// The ideas that keep a chapter from being passed.
pub fn needs_work(required: bool, status: Status) -> bool {
    status == Status::Wrong || (required && status != Status::Covered)
}

/// Copied means most words sit in runs of six or more that also appear in the material.
pub fn copied(explanation: &str, material: &str) -> bool {
    const RUN: usize = 6;
    let (mine, source) = (plain(explanation), plain(material));
    let (mine, source): (Vec<&str>, Vec<&str>) = (mine.split(' ').collect(), source.split(' ').collect());
    if mine.len() < 20 {
        return false;
    }
    let runs: HashSet<&[&str]> = source.windows(RUN).collect();
    let mut hit = vec![false; mine.len()];
    for (i, run) in mine.windows(RUN).enumerate() {
        if runs.contains(run) {
            hit[i..i + RUN].fill(true);
        }
    }
    hit.iter().filter(|h| **h).count() * 10 >= mine.len() * 6
}

#[cfg(test)]
mod tests {
    use super::*;
    use Status::*;

    const MINE: &str = "Then the water is split by light.";
    const BOOK: &str = "In the light reactions, light splits water.";

    fn label(status: Status, evidence: &str, source: &str) -> Label {
        Label {
            id: "1".into(),
            status,
            evidence: evidence.into(),
            source: source.into(),
            hint: String::new(),
        }
    }

    #[test]
    fn passes_when_required_ideas_are_covered() {
        assert!(passed(&[(true, Covered), (true, Covered), (true, Covered), (false, Missing)]));
    }

    #[test]
    fn fails_on_a_missing_required_idea_or_any_wrong_one() {
        assert!(!passed(&[(true, Covered), (true, Covered), (true, Missing)]));
        assert!(!passed(&[(true, Covered), (false, Wrong)]));
        assert!(!passed(&[(false, Covered)]));
    }

    #[test]
    fn needs_seventy_percent_fully_covered() {
        assert!(!passed(&[(true, Covered), (true, Covered), (true, Partial)]));
        assert!(passed(&[(true, Covered), (true, Covered), (true, Covered), (true, Partial)]));
    }

    #[test]
    fn invented_evidence_counts_as_missing() {
        assert_eq!(proven(&label(Covered, "water is split", ""), MINE, BOOK), Covered);
        assert_eq!(proven(&label(Covered, "never written", ""), MINE, BOOK), Missing);
    }

    #[test]
    fn wrong_needs_a_quote_from_both_sides() {
        assert_eq!(proven(&label(Wrong, "water is split", "light splits water"), MINE, BOOK), Wrong);
        assert_eq!(proven(&label(Wrong, "water is split", ""), MINE, BOOK), Missing);
        assert_eq!(proven(&label(Wrong, "water is split", "not in the book"), MINE, BOOK), Missing);
    }

    #[test]
    fn quotes_match_whole_words_and_may_be_shortened() {
        assert!(quoted_in("the water ... by light", MINE));
        assert!(quoted_in("The WATER is split, by light", MINE));
        assert!(!quoted_in("ater is split", MINE));
        assert!(!quoted_in("...", MINE));
    }

    #[test]
    fn spots_copied_text_but_not_own_words() {
        let book = "A larger sample does not repair this. Asking ten thousand gym visitors gives a more precise version of the same wrong answer, because people who never exercise are not there.";
        assert!(copied(book, book));
        assert!(copied(&format!("I think that {book}"), book));
        let own = "If you ask even more people at the gym you still only hear from people who like the gym, so you end up very sure about something that is not true for everybody else.";
        assert!(!copied(own, book));
        assert!(!copied("A larger sample does not repair this.", book));
    }
}
