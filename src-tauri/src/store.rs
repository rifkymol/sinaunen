//! Everything the app remembers, in one SQLite file on the learner's computer.

use crate::{
    ai::Ai,
    exam::{need, size, NewQuestion, Reply, Topic},
    plan,
    rules::{needs_work, Status},
};
use chrono::{Days, NaiveDate};
use rusqlite::{params, Connection, OptionalExtension, Result, Row};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const SCHEMA: &str = "
create table if not exists course (
  id integer primary key, name text not null, pages integer not null default 0, minutes integer not null default 45,
  weekdays text not null default '1234567', status text not null, started_on text, finished_on text);
create table if not exists page (
  course_id integer not null references course on delete cascade, n integer not null, text text not null, primary key (course_id, n));
create table if not exists chapter (
  id integer primary key, course_id integer not null references course on delete cascade, n integer not null,
  title text not null, hook text not null, first_page integer not null, last_page integer not null, minutes integer not null,
  due_on text, passed_on text, seen integer not null default 0,
  note text not null default '', draft text not null default '', follow_up text not null default '');
create table if not exists idea (
  id integer primary key, chapter_id integer not null references chapter on delete cascade,
  idea text not null, required integer not null, page integer not null);
create table if not exists attempt (
  id integer primary key, chapter_id integer not null references chapter on delete cascade, day text not null,
  text text not null, by_ai text not null, outcome text not null, results text not null, term text not null, answer text not null default '');
create table if not exists slip (
  course_id integer not null references course on delete cascade, day text not null, kind text not null, primary key (course_id, day));
create table if not exists exam (
  id integer primary key, course_id integer not null references course on delete cascade, day text not null,
  by_ai text not null, status text not null, due_on text, reviewed text not null default '[]');
create table if not exists question (
  id integer primary key, exam_id integer not null references exam on delete cascade, n integer not null,
  chapter_id integer not null references chapter on delete cascade, idea_id integer not null references idea on delete cascade,
  page integer not null, kind text not null, question text not null, options text not null, answer text not null,
  reply text not null default '', correct integer);
create table if not exists sheet (
  course_id integer not null references course on delete cascade, n integer not null, html text not null, primary key (course_id, n));
create table if not exists simple (
  course_id integer not null references course on delete cascade, page integer not null, by_ai text not null, content text not null,
  primary key (course_id, page));
create table if not exists closed_book (chapter_id integer primary key references chapter on delete cascade);
create table if not exists setting (key text primary key, value text not null);
";

#[derive(Debug, Serialize)]
pub struct Chapter {
    pub id: i64,
    pub n: u32,
    pub title: String,
    pub hook: String,
    pub first_page: u32,
    pub last_page: u32,
    pub minutes: u32,
    pub due_on: Option<NaiveDate>,
    pub passed_on: Option<NaiveDate>,
    /// Whether the plan already showed this chapter turning green.
    pub seen: bool,
    pub note: String,
    pub draft: String,
    pub tried_today: bool,
    /// The learner is explaining, so the chapter stays out of sight until the next check.
    pub closed: bool,
}

/// A planned day that didn't end with a pass: "tried", "missed", or "paused" when the AI was the problem.
#[derive(Debug, PartialEq, Serialize)]
pub struct Slip {
    pub day: NaiveDate,
    pub kind: String,
}

/// What the plan shows about the final exam.
#[derive(Debug, Default, Serialize)]
pub struct Final {
    /// The planned day. It moves along until the exam is passed, so it is never missed.
    pub on: Option<NaiveDate>,
    /// Empty before the first exam, then open, failed, or passed.
    pub status: String,
    pub tried_today: bool,
    pub size: usize,
    pub need: usize,
}

/// The right answer stays out of this, so it can't reach the screen.
#[derive(Debug, Serialize)]
pub struct Question {
    pub id: i64,
    pub n: u32,
    pub chapter_id: i64,
    pub page: u32,
    /// choice, short, or explain
    pub kind: String,
    pub question: String,
    pub options: Vec<String>,
    pub reply: String,
    /// Empty until the exam is handed in.
    pub correct: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct Exam {
    pub id: i64,
    pub course_id: i64,
    /// open, failed, or passed
    pub status: String,
    /// How many answers must be right.
    pub need: usize,
    pub questions: Vec<Question>,
    /// Chapters with a wrong answer that were read again.
    pub reviewed: Vec<i64>,
}

impl Exam {
    /// A new exam opens when every chapter with a wrong answer was read again.
    pub fn all_reviewed(&self) -> bool {
        self.questions.iter().all(|q| q.correct != Some(false) || self.reviewed.contains(&q.chapter_id))
    }
}

#[derive(Debug, Serialize)]
pub struct Course {
    pub id: i64,
    pub name: String,
    pub pages: u32,
    pub minutes: u32,
    pub weekdays: Vec<u8>,
    /// draft, active, ended, or finished
    pub status: String,
    pub started_on: Option<NaiveDate>,
    pub finished_on: Option<NaiveDate>,
    /// True for Word and Markdown files, which are shown from our own pages.
    pub sheets: bool,
    pub chapters: Vec<Chapter>,
    pub slips: Vec<Slip>,
    pub exam: Final,
}

#[derive(Debug, Clone)]
pub struct Idea {
    pub id: i64,
    pub idea: String,
    pub required: bool,
    pub page: u32,
}

/// One key idea in a checked explanation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Verdict {
    pub id: i64,
    pub idea: String,
    pub required: bool,
    pub page: u32,
    pub status: Status,
    pub quote: String,
    pub hint: String,
}

#[derive(Debug, Serialize)]
pub struct Attempt {
    pub id: i64,
    pub chapter_id: i64,
    pub day: NaiveDate,
    pub text: String,
    pub by_ai: String,
    /// passed, again, or follow_up when the text was clearly copied
    pub outcome: String,
    pub results: Vec<Verdict>,
    pub term: String,
    pub answer: String,
    pub follow_up: String,
}

/// An idea that took more than one try before its chapter was passed.
#[derive(Debug, PartialEq, Serialize)]
pub struct Look {
    pub chapter_id: i64,
    pub page: u32,
    pub idea: String,
    pub tries: u32,
}

/// What the Progress screen shows next to the courses themselves.
#[derive(Debug, Serialize)]
pub struct Progress {
    /// Days with at least one check or exam in the last year.
    pub days: u32,
    pub looks: Vec<Look>,
    /// Passed exams: (course, right answers, questions).
    pub scores: Vec<(i64, usize, usize)>,
}

pub struct NewChapter {
    pub title: String,
    pub hook: String,
    pub first_page: u32,
    pub last_page: u32,
    pub minutes: u32,
}

pub struct Store(pub Connection);

fn digits(s: &str) -> Vec<u8> {
    s.bytes().filter(u8::is_ascii_digit).map(|b| b - b'0').collect()
}

fn attempt(r: &Row) -> Result<Attempt> {
    let results: String = r.get(6)?;
    Ok(Attempt {
        id: r.get(0)?,
        chapter_id: r.get(1)?,
        day: r.get(2)?,
        text: r.get(3)?,
        by_ai: r.get(4)?,
        outcome: r.get(5)?,
        results: serde_json::from_str(&results).unwrap_or_default(),
        term: r.get(7)?,
        answer: r.get(8)?,
        follow_up: r.get(9)?,
    })
}

const ATTEMPT: &str = "select a.id, a.chapter_id, a.day, a.text, a.by_ai, a.outcome, a.results, a.term, a.answer, c.follow_up
  from attempt a join chapter c on c.id = a.chapter_id";

impl Store {
    pub fn open(db: Connection) -> Result<Self> {
        db.pragma_update(None, "foreign_keys", true)?;
        db.execute_batch(SCHEMA)?;
        Ok(Self(db))
    }

    pub fn ai(&self) -> Option<Ai> {
        let value: String = self
            .0
            .query_row("select value from setting where key = 'ai'", [], |r| r.get(0))
            .optional()
            .ok()??;
        serde_json::from_str(&value).ok()
    }

    pub fn set_ai(&self, ai: &Ai) -> Result<()> {
        let value = serde_json::to_string(ai).unwrap_or_default();
        self.0.execute("insert or replace into setting values ('ai', ?1)", [value])?;
        Ok(())
    }

    pub fn new_draft(&self, name: &str) -> Result<i64> {
        self.0.execute("insert into course (name, status) values (?1, 'draft')", [name])?;
        Ok(self.0.last_insert_rowid())
    }

    pub fn drafts(&self) -> Result<Vec<i64>> {
        self.0
            .prepare("select id from course where status = 'draft'")?
            .query_map([], |r| r.get(0))?
            .collect()
    }

    pub fn delete_course(&self, id: i64) -> Result<()> {
        self.0.execute("delete from course where id = ?1", [id])?;
        Ok(())
    }

    pub fn status(&self, id: i64) -> Result<String> {
        self.0.query_row("select status from course where id = ?1", [id], |r| r.get(0))
    }

    /// Fills a draft. Planning again replaces the earlier pages and chapters.
    pub fn fill_draft(&mut self, id: i64, name: &str, minutes: u32, weekdays: &[u8], pages: &[String], chapters: &[NewChapter]) -> Result<()> {
        let days: String = weekdays.iter().map(|d| d.to_string()).collect();
        let tx = self.0.transaction()?;
        tx.execute("delete from page where course_id = ?1", [id])?;
        tx.execute("delete from chapter where course_id = ?1", [id])?;
        tx.execute(
            "update course set name = ?2, minutes = ?3, weekdays = ?4, pages = ?5 where id = ?1",
            params![id, name, minutes, days, pages.len()],
        )?;
        for (i, text) in pages.iter().enumerate() {
            tx.execute("insert into page values (?1, ?2, ?3)", params![id, i + 1, text])?;
        }
        for (i, c) in chapters.iter().enumerate() {
            tx.execute(
                "insert into chapter (course_id, n, title, hook, first_page, last_page, minutes) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![id, i + 1, c.title, c.hook, c.first_page, c.last_page, c.minutes],
            )?;
        }
        tx.commit()
    }

    /// The pages we made from a Word or Markdown file. A PDF has none.
    pub fn set_sheets(&mut self, course: i64, sheets: &[String]) -> Result<()> {
        let tx = self.0.transaction()?;
        tx.execute("delete from sheet where course_id = ?1", [course])?;
        for (i, html) in sheets.iter().enumerate() {
            tx.execute("insert into sheet values (?1, ?2, ?3)", params![course, i + 1, html])?;
        }
        tx.commit()
    }

    pub fn sheet(&self, course: i64, n: u32) -> Result<Option<String>> {
        self.0
            .query_row("select html from sheet where course_id = ?1 and n = ?2", params![course, n], |r| r.get(0))
            .optional()
    }

    /// Gives every chapter that isn't passed yet a day, starting on or after `from`.
    pub fn reschedule(&self, course: i64, from: NaiveDate) -> Result<()> {
        let days: String = self.0.query_row("select weekdays from course where id = ?1", [course], |r| r.get(0))?;
        // Days that already belong to a chapter passed early stay with that chapter.
        let last: Option<NaiveDate> = self.0.query_row(
            "select max(due_on) from chapter where course_id = ?1 and passed_on is not null",
            [course],
            |r| r.get(0),
        )?;
        let from = last.map_or(from, |d| from.max(d + Days::new(1)));
        let open: Vec<i64> = self
            .0
            .prepare("select id from chapter where course_id = ?1 and passed_on is null order by n")?
            .query_map([course], |r| r.get(0))?
            .collect::<Result<_>>()?;
        for (id, day) in open.iter().zip(plan::schedule(from, open.len(), &digits(&days))) {
            self.0.execute("update chapter set due_on = ?2 where id = ?1", params![id, day])?;
        }
        Ok(())
    }

    pub fn has_active(&self) -> Result<bool> {
        self.0
            .query_row("select exists (select 1 from course where status = 'active')", [], |r| r.get(0))
    }

    /// Starts a draft or continues a course that was ended.
    pub fn activate(&self, id: i64, today: NaiveDate) -> Result<()> {
        self.0.execute(
            "update course set status = 'active', started_on = coalesce(started_on, ?2), finished_on = null where id = ?1",
            params![id, today],
        )?;
        self.reschedule(id, today)
    }

    pub fn close(&self, id: i64, today: NaiveDate) -> Result<()> {
        self.0.execute(
            "update course set status = 'ended', finished_on = ?2 where id = ?1 and status = 'active'",
            params![id, today],
        )?;
        Ok(())
    }

    /// Planned days that went by without a pass keep their colour, and the rest of the plan moves back.
    pub fn roll(&self, today: NaiveDate) -> Result<()> {
        let Some(course) = self
            .0
            .query_row("select id from course where status = 'active'", [], |r| r.get::<_, i64>(0))
            .optional()?
        else {
            return Ok(());
        };
        while let Some((chapter, due)) = self
            .0
            .query_row(
                "select id, due_on from chapter where course_id = ?1 and passed_on is null and due_on < ?2 order by n limit 1",
                params![course, today],
                |r| Ok((r.get::<_, i64>(0)?, r.get::<_, NaiveDate>(1)?)),
            )
            .optional()?
        {
            let tried: bool = self.0.query_row(
                "select exists (select 1 from attempt where chapter_id = ?1 and day = ?2)",
                params![chapter, due],
                |r| r.get(0),
            )?;
            // "or ignore" keeps a day that was marked as paused.
            self.0.execute(
                "insert or ignore into slip values (?1, ?2, ?3)",
                params![course, due, if tried { "tried" } else { "missed" }],
            )?;
            self.reschedule(course, due + Days::new(1))?;
        }
        Ok(())
    }

    /// The AI failed today, so today can't count as missed.
    pub fn pause_today(&self, chapter: i64, today: NaiveDate) -> Result<()> {
        self.0.execute(
            "insert or ignore into slip select course_id, ?2, 'paused' from chapter where id = ?1",
            params![chapter, today],
        )?;
        Ok(())
    }

    pub fn courses(&self, today: NaiveDate) -> Result<Vec<Course>> {
        let mut list: Vec<Course> = self
            .0
            .prepare(
                "select id, name, pages, minutes, weekdays, status, started_on, finished_on,
                 exists (select 1 from sheet where course_id = course.id) from course order by id desc",
            )?
            .query_map([], |r| {
                Ok(Course {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    pages: r.get(2)?,
                    minutes: r.get(3)?,
                    weekdays: digits(&r.get::<_, String>(4)?),
                    status: r.get(5)?,
                    started_on: r.get(6)?,
                    finished_on: r.get(7)?,
                    sheets: r.get(8)?,
                    chapters: vec![],
                    slips: vec![],
                    exam: Final::default(),
                })
            })?
            .collect::<Result<_>>()?;
        for c in &mut list {
            c.chapters = self
                .0
                .prepare(
                    "select id, n, title, hook, first_page, last_page, minutes, due_on, passed_on, seen, note, draft,
                     exists (select 1 from attempt a where a.chapter_id = chapter.id and a.day = ?2),
                     exists (select 1 from closed_book b where b.chapter_id = chapter.id) from chapter where course_id = ?1 order by n",
                )?
                .query_map(params![c.id, today], |r| {
                    Ok(Chapter {
                        id: r.get(0)?,
                        n: r.get(1)?,
                        title: r.get(2)?,
                        hook: r.get(3)?,
                        first_page: r.get(4)?,
                        last_page: r.get(5)?,
                        minutes: r.get(6)?,
                        due_on: r.get(7)?,
                        passed_on: r.get(8)?,
                        seen: r.get(9)?,
                        note: r.get(10)?,
                        draft: r.get(11)?,
                        tried_today: r.get(12)?,
                        closed: r.get(13)?,
                    })
                })?
                .collect::<Result<_>>()?;
            c.slips = self
                .0
                .prepare("select day, kind from slip where course_id = ?1 order by day")?
                .query_map([c.id], |r| {
                    Ok(Slip {
                        day: r.get(0)?,
                        kind: r.get(1)?,
                    })
                })?
                .collect::<Result<_>>()?;
            c.exam = self.final_exam(c, today)?;
        }
        Ok(list)
    }

    /// A chapter can be checked when its course is running, it isn't passed, and everything before it is.
    pub fn is_open(&self, chapter: i64) -> Result<bool> {
        self.0.query_row(
            "select exists (select 1 from chapter c join course k on k.id = c.course_id
               where c.id = ?1 and k.status = 'active' and c.passed_on is null
               and not exists (select 1 from chapter b where b.course_id = c.course_id and b.n < c.n and b.passed_on is null))",
            [chapter],
            |r| r.get(0),
        )
    }

    pub fn chapter_pages(&self, chapter: i64) -> Result<Vec<(u32, String)>> {
        self.0
            .prepare("select p.n, p.text from page p join chapter c on c.course_id = p.course_id where c.id = ?1 and p.n between c.first_page and c.last_page order by p.n")?
            .query_map([chapter], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect()
    }

    /// The simple version of a page and the AI that wrote it.
    pub fn simple(&self, course: i64, page: u32) -> Result<Option<(String, String)>> {
        self.0
            .query_row(
                "select by_ai, content from simple where course_id = ?1 and page = ?2",
                params![course, page],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
    }

    pub fn set_simple(&self, course: i64, page: u32, by_ai: &str, content: &str) -> Result<()> {
        self.0.execute(
            "insert or replace into simple (course_id, page, by_ai, content) values (?1, ?2, ?3, ?4)",
            params![course, page, by_ai, content],
        )?;
        Ok(())
    }

    /// The simple versions made for a chapter so far.
    pub fn chapter_simple(&self, chapter: i64) -> Result<Vec<String>> {
        self.0
            .prepare("select s.content from simple s join chapter c on c.course_id = s.course_id where c.id = ?1 and s.page between c.first_page and c.last_page order by s.page")?
            .query_map([chapter], |r| r.get(0))?
            .collect()
    }

    /// The chapter a page belongs to, when the learner has reached it: (id, title).
    pub fn reached(&self, course: i64, page: u32) -> Result<Option<(i64, String)>> {
        let found: Option<(i64, String, bool)> = self
            .0
            .query_row(
                "select id, title, passed_on is not null from chapter where course_id = ?1 and ?2 between first_page and last_page",
                params![course, page],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        Ok(match found {
            Some((id, title, passed)) if passed || self.is_open(id)? => Some((id, title)),
            _ => None,
        })
    }

    pub fn ideas(&self, chapter: i64) -> Result<Vec<Idea>> {
        self.0
            .prepare("select id, idea, required, page from idea where chapter_id = ?1 order by id")?
            .query_map([chapter], |r| {
                Ok(Idea {
                    id: r.get(0)?,
                    idea: r.get(1)?,
                    required: r.get(2)?,
                    page: r.get(3)?,
                })
            })?
            .collect()
    }

    pub fn set_ideas(&mut self, chapter: i64, ideas: &[(String, bool, u32)], follow_up: &str) -> Result<()> {
        let tx = self.0.transaction()?;
        for (idea, required, page) in ideas {
            tx.execute(
                "insert into idea (chapter_id, idea, required, page) values (?1, ?2, ?3, ?4)",
                params![chapter, idea, required, page],
            )?;
        }
        tx.execute("update chapter set follow_up = ?2 where id = ?1", params![chapter, follow_up])?;
        tx.commit()
    }

    pub fn save_note(&self, chapter: i64, text: &str) -> Result<()> {
        self.0.execute("update chapter set note = ?2 where id = ?1", params![chapter, text])?;
        Ok(())
    }

    pub fn save_draft(&self, chapter: i64, text: &str) -> Result<()> {
        self.0.execute("update chapter set draft = ?2 where id = ?1", params![chapter, text])?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn add_attempt(&self, chapter: i64, day: NaiveDate, text: &str, by_ai: &str, outcome: &str, results: &[Verdict], term: &str) -> Result<i64> {
        self.0.execute(
            "insert into attempt (chapter_id, day, text, by_ai, outcome, results, term) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![chapter, day, text, by_ai, outcome, serde_json::to_string(results).unwrap_or_default(), term],
        )?;
        let id = self.0.last_insert_rowid();
        // The AI worked after all, so today is a normal day again.
        self.0.execute(
            "delete from slip where day = ?2 and kind = 'paused' and course_id = (select course_id from chapter where id = ?1)",
            params![chapter, day],
        )?;
        // Every check opens the chapter again.
        self.close_book(chapter, false)?;
        self.pass_if(chapter, outcome, day)?;
        Ok(id)
    }

    pub fn close_book(&self, chapter: i64, closed: bool) -> Result<()> {
        self.0.execute(
            if closed {
                "insert or ignore into closed_book values (?1)"
            } else {
                "delete from closed_book where chapter_id = ?1"
            },
            [chapter],
        )?;
        Ok(())
    }

    pub fn progress(&self, today: NaiveDate) -> Result<Progress> {
        let days = self.0.query_row(
            "select count(*) from (select day from attempt union select day from exam where status <> 'open') where day > ?1 and day <= ?2",
            params![today - Days::new(365), today],
            |r| r.get(0),
        )?;
        let tries: Vec<(i64, String)> = self
            .0
            .prepare("select a.chapter_id, a.results from attempt a join chapter c on c.id = a.chapter_id where c.passed_on is not null order by a.id desc")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<Result<_>>()?;
        let mut looks: Vec<(i64, Look)> = vec![];
        for (chapter_id, results) in tries {
            for v in serde_json::from_str::<Vec<Verdict>>(&results).unwrap_or_default() {
                if !needs_work(v.required, v.status) {
                    continue;
                }
                match looks.iter_mut().find(|l| l.0 == v.id) {
                    Some(l) => l.1.tries += 1,
                    None => looks.push((
                        v.id,
                        Look {
                            chapter_id,
                            page: v.page,
                            idea: v.idea,
                            tries: 2,
                        },
                    )),
                }
            }
        }
        // The hardest ideas first, and the newest of those before the older ones.
        looks.sort_by_key(|l| std::cmp::Reverse(l.1.tries));
        looks.truncate(8);
        let finished: Vec<i64> = self
            .0
            .prepare("select id from course where status = 'finished'")?
            .query_map([], |r| r.get(0))?
            .collect::<Result<_>>()?;
        let mut scores = vec![];
        for course in finished {
            if let Some(e) = self.exam(course)?.filter(|e| e.status == "passed") {
                scores.push((course, e.questions.iter().filter(|q| q.correct == Some(true)).count(), e.questions.len()));
            }
        }
        Ok(Progress {
            days,
            looks: looks.into_iter().map(|l| l.1).collect(),
            scores,
        })
    }

    pub fn update_attempt(&self, a: &Attempt, today: NaiveDate) -> Result<()> {
        self.0.execute(
            "update attempt set outcome = ?2, results = ?3, answer = ?4 where id = ?1",
            params![a.id, a.outcome, serde_json::to_string(&a.results).unwrap_or_default(), a.answer],
        )?;
        self.pass_if(a.chapter_id, &a.outcome, today)
    }

    fn pass_if(&self, chapter: i64, outcome: &str, day: NaiveDate) -> Result<()> {
        if outcome == "passed" {
            self.0
                .execute("update chapter set passed_on = ?2 where id = ?1 and passed_on is null", params![chapter, day])?;
        }
        Ok(())
    }

    pub fn attempt(&self, id: i64) -> Result<Attempt> {
        self.0.query_row(&format!("{ATTEMPT} where a.id = ?1"), [id], attempt)
    }

    pub fn history(&self, chapter: i64) -> Result<Vec<Attempt>> {
        self.0
            .prepare(&format!("{ATTEMPT} where a.chapter_id = ?1 order by a.id"))?
            .query_map([chapter], attempt)?
            .collect()
    }

    fn final_exam(&self, c: &Course, today: NaiveDate) -> Result<Final> {
        let last: Option<(String, Option<NaiveDate>)> = self
            .0
            .query_row("select status, due_on from exam where course_id = ?1 order by id desc limit 1", [c.id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        let (status, due) = last.unwrap_or_default();
        let on = match c.status.as_str() {
            _ if status == "passed" => due,
            "draft" | "active" => {
                let free = c.chapters.iter().filter_map(|x| x.due_on).max().map_or(today, |d| today.max(d + Days::new(1)));
                plan::schedule(free, 1, &c.weekdays).first().copied()
            }
            _ => None,
        };
        let tried_today = self.0.query_row(
            "select exists (select 1 from exam where course_id = ?1 and day = ?2 and status = 'failed')",
            params![c.id, today],
            |r| r.get(0),
        )?;
        let ideas: usize = self.0.query_row(
            "select count(*) from idea i join chapter c on c.id = i.chapter_id where c.course_id = ?1",
            [c.id],
            |r| r.get(0),
        )?;
        let size = size(c.chapters.len()).min(ideas);
        Ok(Final {
            on,
            status,
            tried_today,
            size,
            need: need(size),
        })
    }

    /// The exam opens when the course is running and every chapter is passed.
    pub fn exam_is_open(&self, course: i64) -> Result<bool> {
        self.0.query_row(
            "select exists (select 1 from course where id = ?1 and status = 'active')
               and exists (select 1 from chapter where course_id = ?1)
               and not exists (select 1 from chapter where course_id = ?1 and passed_on is null)",
            [course],
            |r| r.get(0),
        )
    }

    /// Every key idea of the course in random order, with what earlier exams did with it.
    pub fn topics(&self, course: i64) -> Result<Vec<Topic>> {
        self.0
            .prepare(
                "select i.id, i.chapter_id, i.idea, i.required, i.page, p.text,
                   (select count(*) from question q where q.idea_id = i.id),
                   exists (select 1 from question q where q.idea_id = i.id and q.correct = 0
                     and q.exam_id = (select max(id) from exam where course_id = ?1))
                 from idea i join chapter c on c.id = i.chapter_id join page p on p.course_id = c.course_id and p.n = i.page
                 where c.course_id = ?1 order by random()",
            )?
            .query_map([course], |r| {
                Ok(Topic {
                    idea_id: r.get(0)?,
                    chapter_id: r.get(1)?,
                    idea: r.get(2)?,
                    required: r.get(3)?,
                    page: r.get(4)?,
                    text: r.get(5)?,
                    asked: r.get(6)?,
                    missed: r.get(7)?,
                })
            })?
            .collect()
    }

    pub fn asked(&self, course: i64) -> Result<Vec<String>> {
        self.0
            .prepare("select q.question from question q join exam e on e.id = q.exam_id where e.course_id = ?1 order by q.id")?
            .query_map([course], |r| r.get(0))?
            .collect()
    }

    pub fn add_exam(&mut self, course: i64, day: NaiveDate, by_ai: &str, questions: &[NewQuestion]) -> Result<()> {
        let tx = self.0.transaction()?;
        tx.execute(
            "insert into exam (course_id, day, by_ai, status) values (?1, ?2, ?3, 'open')",
            params![course, day, by_ai],
        )?;
        let exam = tx.last_insert_rowid();
        for (i, q) in questions.iter().enumerate() {
            tx.execute(
                "insert into question (exam_id, n, chapter_id, idea_id, page, kind, question, options, answer) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    exam,
                    i + 1,
                    q.topic.chapter_id,
                    q.topic.idea_id,
                    q.topic.page,
                    q.kind,
                    q.question,
                    serde_json::to_string(&q.options).unwrap_or_default(),
                    q.answer
                ],
            )?;
        }
        tx.commit()
    }

    /// The newest exam of a course.
    pub fn exam(&self, course: i64) -> Result<Option<Exam>> {
        let Some((id, status, reviewed)) = self
            .0
            .query_row(
                "select id, status, reviewed from exam where course_id = ?1 order by id desc limit 1",
                [course],
                |r| Ok((r.get::<_, i64>(0)?, r.get(1)?, r.get::<_, String>(2)?)),
            )
            .optional()?
        else {
            return Ok(None);
        };
        let questions: Vec<Question> = self
            .0
            .prepare("select id, n, chapter_id, page, kind, question, options, reply, correct from question where exam_id = ?1 order by n")?
            .query_map([id], |r| {
                Ok(Question {
                    id: r.get(0)?,
                    n: r.get(1)?,
                    chapter_id: r.get(2)?,
                    page: r.get(3)?,
                    kind: r.get(4)?,
                    question: r.get(5)?,
                    options: serde_json::from_str(&r.get::<_, String>(6)?).unwrap_or_default(),
                    reply: r.get(7)?,
                    correct: r.get(8)?,
                })
            })?
            .collect::<Result<_>>()?;
        Ok(Some(Exam {
            id,
            course_id: course,
            status,
            need: need(questions.len()),
            questions,
            reviewed: serde_json::from_str(&reviewed).unwrap_or_default(),
        }))
    }

    /// Answers can change until the exam is handed in.
    pub fn save_reply(&self, question: i64, text: &str) -> Result<()> {
        self.0.execute(
            "update question set reply = ?2 where id = ?1 and exam_id in (select id from exam where status = 'open')",
            params![question, text],
        )?;
        Ok(())
    }

    /// The answers of an exam together with what was expected.
    pub fn replies(&self, exam: i64) -> Result<Vec<(String, Reply)>> {
        self.0
            .prepare(
                "select q.kind, q.id, q.question, q.answer, q.reply, q.page, p.text
                 from question q join exam e on e.id = q.exam_id join page p on p.course_id = e.course_id and p.n = q.page
                 where q.exam_id = ?1 order by q.n",
            )?
            .query_map([exam], |r| {
                Ok((
                    r.get(0)?,
                    Reply {
                        id: r.get(1)?,
                        question: r.get(2)?,
                        expected: r.get(3)?,
                        reply: r.get(4)?,
                        page: r.get(5)?,
                        text: r.get(6)?,
                    },
                ))
            })?
            .collect()
    }

    /// Saves the marks of an open exam. Passing it finishes the course.
    pub fn finish_exam(&mut self, exam: &Exam, right: &HashSet<i64>, by_ai: &str, today: NaiveDate) -> Result<()> {
        let planned = self.courses(today)?.into_iter().find(|c| c.id == exam.course_id).and_then(|c| c.exam.on);
        let passed = right.len() >= exam.need;
        let tx = self.0.transaction()?;
        for q in &exam.questions {
            tx.execute("update question set correct = ?2 where id = ?1", params![q.id, right.contains(&q.id)])?;
        }
        tx.execute(
            "update exam set status = ?2, day = ?3, by_ai = ?4, due_on = ?5 where id = ?1",
            params![exam.id, if passed { "passed" } else { "failed" }, today, by_ai, planned.filter(|_| passed)],
        )?;
        if passed {
            tx.execute("delete from slip where course_id = ?1 and day = ?2", params![exam.course_id, today])?;
            tx.execute(
                "update course set status = 'finished', finished_on = ?2 where id = ?1",
                params![exam.course_id, today],
            )?;
        } else if planned == Some(today) {
            tx.execute("insert or replace into slip values (?1, ?2, 'tried')", params![exam.course_id, today])?;
        }
        tx.commit()
    }

    pub fn set_reviewed(&self, exam: i64, chapters: &[i64]) -> Result<()> {
        self.0.execute(
            "update exam set reviewed = ?2 where id = ?1",
            params![exam, serde_json::to_string(chapters).unwrap_or_default()],
        )?;
        Ok(())
    }

    pub fn mark_seen(&self, course: i64) -> Result<()> {
        self.0
            .execute("update chapter set seen = 1 where course_id = ?1 and passed_on is not null", [course])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2027, 1, d).unwrap()
    }

    /// Four chapters, one a day from January 4, 2027, which is a Monday.
    fn course() -> (Store, i64, Vec<i64>) {
        let mut s = Store::open(Connection::open_in_memory().unwrap()).unwrap();
        let id = s.new_draft("Test").unwrap();
        let chapters: Vec<NewChapter> = (1..=4)
            .map(|n| NewChapter {
                title: format!("Chapter {n}"),
                hook: String::new(),
                first_page: n,
                last_page: n,
                minutes: 30,
            })
            .collect();
        s.fill_draft(
            id,
            "Test",
            45,
            &[1, 2, 3, 4, 5, 6, 7],
            &["one".into(), "two".into(), "three".into(), "four".into()],
            &chapters,
        )
        .unwrap();
        s.activate(id, day(4)).unwrap();
        let ids = s.courses(day(4)).unwrap()[0].chapters.iter().map(|c| c.id).collect();
        (s, id, ids)
    }

    fn due(s: &Store) -> Vec<NaiveDate> {
        s.courses(day(4)).unwrap()[0].chapters.iter().map(|c| c.due_on.unwrap()).collect()
    }

    fn slips(s: &Store) -> Vec<(NaiveDate, String)> {
        s.courses(day(4)).unwrap().remove(0).slips.into_iter().map(|x| (x.day, x.kind)).collect()
    }

    #[test]
    fn a_missed_day_stays_red_and_the_plan_moves_back() {
        let (s, _, ids) = course();
        s.add_attempt(ids[0], day(4), "text", "ai", "again", &[], "").unwrap();
        s.roll(day(6)).unwrap();
        assert_eq!(slips(&s), [(day(4), "tried".into()), (day(5), "missed".into())]);
        assert_eq!(due(&s), [day(6), day(7), day(8), day(9)]);
        s.roll(day(6)).unwrap();
        assert_eq!(slips(&s).len(), 2);
    }

    #[test]
    fn the_book_stays_closed_until_the_next_check() {
        let (s, _, ids) = course();
        let closed = || s.courses(day(4)).unwrap()[0].chapters[0].closed;
        s.close_book(ids[0], true).unwrap();
        s.close_book(ids[0], true).unwrap();
        assert!(closed());
        s.add_attempt(ids[0], day(4), "text", "ai", "again", &[], "").unwrap();
        assert!(!closed());
    }

    #[test]
    fn progress_lists_the_ideas_that_took_more_than_one_try() {
        let (s, _, ids) = course();
        let verdict = |id, status| Verdict {
            id,
            idea: format!("Idea {id}"),
            required: true,
            page: 1,
            status,
            quote: String::new(),
            hint: String::new(),
        };
        let weak = [verdict(1, Status::Missing), verdict(2, Status::Covered), verdict(3, Status::Partial)];
        s.add_attempt(ids[0], day(4), "text", "ai", "again", &weak, "").unwrap();
        s.add_attempt(ids[0], day(5), "text", "ai", "again", &weak[..2], "").unwrap();
        assert!(s.progress(day(5)).unwrap().looks.is_empty(), "a chapter that is still open gives nothing away");
        s.add_attempt(ids[0], day(5), "text", "ai", "passed", &[verdict(1, Status::Covered)], "")
            .unwrap();
        let p = s.progress(day(5)).unwrap();
        assert_eq!(
            p.looks.iter().map(|l| (l.idea.as_str(), l.tries)).collect::<Vec<_>>(),
            [("Idea 1", 3), ("Idea 3", 2)]
        );
        assert_eq!((p.days, p.scores.len()), (2, 0));
    }

    #[test]
    fn only_pages_the_learner_has_reached_can_be_simplified() {
        let (s, id, ids) = course();
        assert_eq!(s.reached(id, 1).unwrap(), Some((ids[0], "Chapter 1".into())));
        assert_eq!(s.reached(id, 2).unwrap(), None);
        s.add_attempt(ids[0], day(4), "text", "ai", "passed", &[], "").unwrap();
        assert!(s.reached(id, 1).unwrap().is_some() && s.reached(id, 2).unwrap().is_some());
        assert_eq!(s.reached(id, 9).unwrap(), None);
    }

    #[test]
    fn only_word_and_markdown_courses_have_sheets() {
        let (mut s, id, _) = course();
        assert!(!s.courses(day(4)).unwrap()[0].sheets);
        s.set_sheets(id, &["<p>old</p>".into(), "<p>two</p>".into()]).unwrap();
        s.set_sheets(id, &["<p>new</p>".into()]).unwrap();
        assert!(s.courses(day(4)).unwrap()[0].sheets);
        assert_eq!((s.sheet(id, 1).unwrap().as_deref(), s.sheet(id, 2).unwrap()), (Some("<p>new</p>"), None));
        s.delete_course(id).unwrap();
        assert_eq!(s.sheet(id, 1).unwrap(), None);
    }

    #[test]
    fn a_simple_page_is_kept_and_can_be_replaced() {
        let (s, id, ids) = course();
        s.set_simple(id, 1, "old", "{}").unwrap();
        s.set_simple(id, 1, "new", "{1}").unwrap();
        assert_eq!(s.simple(id, 1).unwrap(), Some(("new".into(), "{1}".into())));
        assert_eq!((s.chapter_simple(ids[0]).unwrap().len(), s.chapter_simple(ids[1]).unwrap().len()), (1, 0));
        s.delete_course(id).unwrap();
        assert_eq!(s.simple(id, 1).unwrap(), None);
    }

    #[test]
    fn a_day_the_ai_failed_is_not_missed() {
        let (s, _, ids) = course();
        s.pause_today(ids[0], day(4)).unwrap();
        s.roll(day(5)).unwrap();
        assert_eq!(slips(&s), [(day(4), "paused".into())]);
    }

    #[test]
    fn chapters_passed_early_keep_their_days() {
        let (s, _, ids) = course();
        for id in &ids[..3] {
            s.add_attempt(*id, day(4), "text", "ai", "passed", &[], "").unwrap();
        }
        s.roll(day(7)).unwrap();
        assert!(slips(&s).is_empty());
        s.roll(day(8)).unwrap();
        assert_eq!(slips(&s), [(day(7), "missed".into())]);
        assert_eq!(due(&s), [day(4), day(5), day(6), day(8)]);
    }

    #[test]
    fn only_the_next_chapter_is_open() {
        let (s, _, ids) = course();
        assert!(s.is_open(ids[0]).unwrap());
        assert!(!s.is_open(ids[1]).unwrap());
        s.add_attempt(ids[0], day(4), "text", "ai", "passed", &[], "").unwrap();
        assert!(!s.is_open(ids[0]).unwrap());
        assert!(s.is_open(ids[1]).unwrap());
    }

    #[test]
    fn a_break_leaves_no_red_days() {
        let (s, id, ids) = course();
        s.add_attempt(ids[0], day(4), "text", "ai", "passed", &[], "").unwrap();
        s.close(id, day(4)).unwrap();
        s.roll(day(20)).unwrap();
        s.activate(id, day(20)).unwrap();
        s.roll(day(20)).unwrap();
        assert!(slips(&s).is_empty());
        assert_eq!(due(&s), [day(4), day(20), day(21), day(22)]);
    }

    #[test]
    fn deleting_a_course_removes_everything_in_it() {
        let (s, id, ids) = course();
        s.add_attempt(ids[0], day(4), "text", "ai", "again", &[], "").unwrap();
        s.delete_course(id).unwrap();
        for table in ["course", "page", "chapter", "attempt"] {
            let left: i64 = s.0.query_row(&format!("select count(*) from {table}"), [], |r| r.get(0)).unwrap();
            assert_eq!(left, 0, "{table}");
        }
    }

    /// Passes all four chapters on January 4, each with three key ideas, and writes an exam.
    fn with_exam() -> (Store, i64) {
        let (mut s, id, chapters) = course();
        for c in &chapters {
            s.set_ideas(*c, &[1, 2, 3].map(|n| (format!("Idea {n}"), true, 1)), "").unwrap();
            s.add_attempt(*c, day(4), "text", "ai", "passed", &[], "").unwrap();
        }
        new_exam(&mut s, id);
        (s, id)
    }

    fn new_exam(s: &mut Store, id: i64) {
        let list: Vec<NewQuestion> = crate::exam::choose(s.topics(id).unwrap())
            .into_iter()
            .map(|topic| NewQuestion {
                topic,
                kind: "short".into(),
                question: "?".into(),
                options: vec![],
                answer: "yes".into(),
            })
            .collect();
        s.add_exam(id, day(4), "ai", &list).unwrap();
    }

    fn hand_in(s: &mut Store, id: i64, right: usize, today: NaiveDate) -> Exam {
        let exam = s.exam(id).unwrap().unwrap();
        let right = exam.questions.iter().take(right).map(|q| q.id).collect();
        s.finish_exam(&exam, &right, "ai", today).unwrap();
        s.exam(id).unwrap().unwrap()
    }

    #[test]
    fn the_exam_opens_after_the_last_chapter_and_is_never_missed() {
        let (s, id, chapters) = course();
        let on = |s: &Store, today| s.courses(today).unwrap().remove(0).exam.on;
        assert!(!s.exam_is_open(id).unwrap());
        assert_eq!(on(&s, day(4)), Some(day(8)));
        for c in chapters {
            s.add_attempt(c, day(4), "text", "ai", "passed", &[], "").unwrap();
        }
        assert!(s.exam_is_open(id).unwrap());
        s.roll(day(20)).unwrap();
        assert_eq!(on(&s, day(20)), Some(day(20)));
        assert!(slips(&s).is_empty());
    }

    #[test]
    fn passing_the_exam_finishes_the_course() {
        let (mut s, id) = with_exam();
        let exam = s.exam(id).unwrap().unwrap();
        assert_eq!((exam.questions.len(), exam.need), (12, 9));
        assert!(exam.questions.iter().all(|q| q.correct.is_none()));
        assert_eq!(hand_in(&mut s, id, 9, day(4)).status, "passed");
        let c = s.courses(day(4)).unwrap().remove(0);
        assert_eq!((c.status.as_str(), c.finished_on, c.exam.on), ("finished", Some(day(4)), Some(day(8))));
    }

    #[test]
    fn a_failed_exam_asks_for_a_review_of_the_weak_chapters_only() {
        let (mut s, id) = with_exam();
        let exam = hand_in(&mut s, id, 8, day(8));
        assert_eq!(exam.status, "failed");
        assert_eq!(slips(&s), [(day(8), "tried".into())]);
        assert!(!exam.all_reviewed());
        let weak: HashSet<i64> = exam.questions.iter().filter(|q| q.correct == Some(false)).map(|q| q.chapter_id).collect();
        s.set_reviewed(exam.id, &weak.into_iter().collect::<Vec<_>>()).unwrap();
        assert!(s.exam(id).unwrap().unwrap().all_reviewed());
        // Handed in means closed: its answers can't change any more.
        s.save_reply(exam.questions[0].id, "late").unwrap();
        assert_eq!(s.exam(id).unwrap().unwrap().questions[0].reply, "");
        assert_eq!(s.topics(id).unwrap().iter().filter(|t| t.missed).count(), 4);

        new_exam(&mut s, id);
        assert_eq!(hand_in(&mut s, id, 12, day(8)).status, "passed");
        assert!(slips(&s).is_empty());
    }
}
