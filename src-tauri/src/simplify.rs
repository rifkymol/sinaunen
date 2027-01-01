//! An easier explanation of one page. It helps the learner, but explanations are still checked against the original.

use crate::ai::{ask_about, Ai, Fail};
use serde::{Deserialize, Serialize};
use std::{sync::atomic::AtomicBool, time::Duration};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Simple {
    pub title: String,
    pub text: Vec<String>,
    pub steps: Vec<Step>,
    pub chart: Chart,
    /// Versions saved before pictures existed have none.
    #[serde(default)]
    pub pictures: Vec<Picture>,
}

/// A picture from the page itself, shown after a paragraph. The AI only chooses it by number.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Picture {
    pub figure: usize,
    pub after: usize,
    /// Where it is on a PDF page, filled in by our own code: left, top, width and height, from 0 to 1.
    #[serde(default)]
    pub area: [f64; 4],
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Step {
    pub label: String,
    pub note: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Chart {
    pub title: String,
    pub unit: String,
    /// "page", "picture", "example" or "none"
    pub numbers: String,
    pub bars: Vec<Bar>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Bar {
    pub label: String,
    pub value: f64,
}

impl Simple {
    /// Everything a learner could copy from it.
    pub fn words(&self) -> String {
        format!("{}\n{}", self.title, self.text.join("\n"))
    }
}

/// Every number in a text. Both 1,200 and 1.200 are also read as 1200.
fn numbers_in(text: &str) -> Vec<f64> {
    text.split(|c: char| !c.is_ascii_digit() && c != '.' && c != ',')
        .map(|n| n.trim_matches(['.', ',']))
        .filter(|n| !n.is_empty())
        .flat_map(|n| [n.replace(',', ""), n.replace(['.', ','], ""), n.replace(',', ".")])
        .filter_map(|n| n.parse().ok())
        .collect()
}

/// Leaves out drawings that can't be shown, and never lets made-up numbers pass as numbers from the page.
fn tidy(mut s: Simple, page: &str, picture: bool, figures: &[[f64; 4]]) -> Option<Simple> {
    s.title = s.title.trim().into();
    s.text = s.text.iter().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).collect();
    if s.title.is_empty() || s.text.is_empty() {
        return None;
    }
    if !(2..=6).contains(&s.steps.len()) || s.steps.iter().any(|x| x.label.trim().is_empty()) {
        s.steps.clear();
    }
    let (mut shown, paragraphs) = (vec![], s.text.len());
    for p in std::mem::take(&mut s.pictures) {
        // Figures are numbered from 1. One that doesn't exist, or comes twice, is left out.
        let Some(area) = p.figure.checked_sub(1).and_then(|i| figures.get(i)) else {
            continue;
        };
        if shown.iter().all(|x: &Picture| x.figure != p.figure) && shown.len() < 3 {
            shown.push(Picture {
                figure: p.figure,
                after: p.after.clamp(1, paragraphs),
                area: *area,
            });
        }
    }
    s.pictures = shown;
    let bars = &s.chart.bars;
    let whole = (2..=6).contains(&bars.len()) && bars.iter().all(|b| b.value.is_finite() && b.value >= 0.0 && !b.label.trim().is_empty());
    if !whole || bars.iter().all(|b| b.value == 0.0) {
        s.chart = Chart {
            numbers: "none".into(),
            ..Chart::default()
        };
    } else if s.chart.numbers == "page" {
        let known = numbers_in(page);
        if !bars.iter().all(|b| known.contains(&b.value)) {
            // The text doesn't have them, so the AI can only have read them off a picture.
            s.chart.numbers = if picture { "picture" } else { "example" }.into();
        }
    } else {
        s.chart.numbers = "example".into();
    }
    Some(s)
}

/// Tells the AI where each figure is, so it can match the numbers with what it sees.
fn list(figures: &[[f64; 4]]) -> String {
    let line = |(i, [x, y, w, h]): (usize, &[f64; 4])| {
        let n = i + 1;
        if *w == 0.0 {
            return format!("{n}: picture {n} from the top\n");
        }
        let percent = |v: f64| (v * 100.0).round();
        format!(
            "{n}: starts {}% from the left and {}% from the top, {}% wide, {}% high\n",
            percent(*x),
            percent(*y),
            percent(*w),
            percent(*h)
        )
    };
    figures.iter().enumerate().map(line).collect()
}

/// Everything about the page that is being explained.
pub struct Page<'a> {
    pub chapter: &'a str,
    pub before: &'a str,
    pub text: &'a str,
    /// A JPEG of the page or of the pictures on it, so drawings count too.
    pub image: Option<&'a [u8]>,
    /// Where the figures are. Pictures in a Word or Markdown file have no place, only an order.
    pub figures: &'a [[f64; 4]],
}

/// `tried` is the version that didn't help enough.
pub fn simplify(ai: &Ai, page: &Page, tried: Option<&Simple>, stop: &AtomicBool) -> Result<Simple, Fail> {
    let Page { chapter, before, text, .. } = page;
    let mut input = format!("<chapter>{chapter}</chapter>\n<page_before>\n{before}\n</page_before>\n<page>\n{text}\n</page>");
    if !page.figures.is_empty() {
        input += &format!("\n<figures>\n{}</figures>", list(page.figures));
    }
    if let Some(old) = tried {
        input += &format!("\n<already_tried>\n{}\n</already_tried>", old.words());
    }
    let reply: Simple = ask_about(
        ai,
        include_str!("../prompts/simplify.md"),
        include_str!("../prompts/simplify.schema.json"),
        &input,
        page.image,
        stop,
        Duration::from_secs(180),
    )?;
    tidy(reply, text, page.image.is_some(), page.figures).ok_or_else(|| Fail::new("other", "The simple version came back empty. Try again."))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn simple(steps: usize, numbers: &str, values: &[f64]) -> Simple {
        Simple {
            title: " A title ".into(),
            text: vec!["One.".into(), "  ".into()],
            steps: vec![
                Step {
                    label: "Step".into(),
                    note: String::new()
                };
                steps
            ],
            chart: Chart {
                title: "Chart".into(),
                unit: "%".into(),
                numbers: numbers.into(),
                bars: values
                    .iter()
                    .map(|v| Bar {
                        label: "Bar".into(),
                        value: *v,
                    })
                    .collect(),
            },
            pictures: vec![],
        }
    }

    #[test]
    fn drawings_that_make_no_sense_are_left_out() {
        let s = tidy(simple(1, "page", &[5.0]), "5", true, &[]).unwrap();
        assert_eq!((s.title.as_str(), s.text.len(), s.steps.len(), s.chart.bars.len()), ("A title", 1, 0, 0));
        assert!(tidy(simple(0, "page", &[0.0, 0.0]), "0", true, &[]).unwrap().chart.bars.is_empty());
        assert!(tidy(simple(0, "page", &[-1.0, 2.0]), "1 2", true, &[]).unwrap().chart.bars.is_empty());
        assert!(tidy(
            Simple {
                text: vec![],
                ..simple(0, "none", &[])
            },
            "",
            true,
            &[]
        )
        .is_none());
    }

    #[test]
    fn only_real_figures_are_shown_and_only_once() {
        let (a, b) = ([0.1, 0.2, 0.5, 0.3], [0.0; 4]);
        let pick = |figure, after| Picture { figure, after, area: [9.0; 4] };
        let reply = Simple {
            pictures: vec![pick(0, 1), pick(1, 7), pick(1, 1), pick(3, 1), pick(2, 0)],
            ..simple(0, "none", &[])
        };
        let shown = tidy(reply, "", true, &[a, b]).unwrap().pictures;
        assert_eq!(shown.iter().map(|p| (p.figure, p.after, p.area)).collect::<Vec<_>>(), [(1, 1, a), (2, 1, b)]);
        assert_eq!(
            list(&[a, b]),
            "1: starts 10% from the left and 20% from the top, 50% wide, 30% high\n2: picture 2 from the top\n"
        );
        let old = r#"{"title":"T","text":["A"],"steps":[],"chart":{"title":"","unit":"","numbers":"none","bars":[]}}"#;
        assert!(serde_json::from_str::<Simple>(old).unwrap().pictures.is_empty());
    }

    #[test]
    fn made_up_numbers_are_never_shown_as_real() {
        let from = |said, values: &[f64], page| tidy(simple(0, said, values), page, true, &[]).unwrap().chart.numbers;
        assert_eq!(from("page", &[1200.0, 2.5], "It rose to 1,200 people, or 2.5%."), "page");
        assert_eq!(from("page", &[1200.0, 2.5], "Naik menjadi 1.200 orang, atau 2,5%."), "page");
        assert_eq!(from("page", &[30.0, 80.0], "Most of them exercise."), "picture");
        assert_eq!(
            tidy(simple(0, "page", &[30.0, 80.0]), "No picture here.", false, &[]).unwrap().chart.numbers,
            "example"
        );
        assert_eq!(from("example", &[30.0, 80.0], "30 and 80"), "example");
        assert_eq!(from("none", &[30.0, 80.0], "30 and 80"), "example");
    }
}
