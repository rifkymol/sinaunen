mod ai;
mod exam;
mod models;
mod plan;
mod rules;
mod simplify;
mod store;
mod study;
mod update;
mod usage;

use ai::{Ai, Fail, Found};
use base64::{prelude::BASE64_STANDARD, Engine};
use chrono::{Local, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use simplify::Simple;
use std::{
    collections::HashSet,
    env, fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard, TryLockError,
    },
    thread,
    time::Duration,
};
use store::{Attempt, Course, Exam, Progress, Store};
use tauri::{ipc::Response, Manager, State, WebviewWindowBuilder};

struct App {
    store: Mutex<Store>,
    files: PathBuf,
    /// Key ideas and exams are written once, even when two screens ask for them.
    writing: Mutex<()>,
    /// Stops the plan or check that is running now.
    stop: Mutex<Arc<AtomicBool>>,
    /// Stops the pages that are being simplified. They run next to everything else.
    stop_simple: Mutex<Arc<AtomicBool>>,
}

type Answer<T> = Result<T, Fail>;

fn today() -> NaiveDate {
    Local::now().date_naive()
}

fn no(message: &str) -> Fail {
    Fail::new("other", message)
}

impl App {
    fn store(&self) -> MutexGuard<'_, Store> {
        self.store.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Where our copy of a course's file can be. Only one of them exists.
    fn copies(&self, course: i64) -> [PathBuf; 3] {
        ["pdf", "docx", "md"].map(|kind| self.files.join(format!("{course}.{kind}")))
    }

    fn ai(&self) -> Answer<Ai> {
        self.store().ai().ok_or_else(|| no("Choose an AI in Settings first."))
    }

    fn new_stop(&self) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        *self.stop.lock().unwrap_or_else(|e| e.into_inner()) = flag.clone();
        flag
    }

    fn remove(&self, course: i64) -> Answer<()> {
        self.store().delete_course(course)?;
        for file in self.copies(course).iter().filter(|f| f.exists()) {
            fs::remove_file(file)?;
        }
        Ok(())
    }

    /// Waits until nothing else is being written. The learner can stop waiting.
    fn turn(&self, stop: &AtomicBool) -> Answer<MutexGuard<'_, ()>> {
        loop {
            match self.writing.try_lock() {
                Ok(turn) => return Ok(turn),
                Err(TryLockError::Poisoned(e)) => return Ok(e.into_inner()),
                Err(TryLockError::WouldBlock) if stop.load(Ordering::Relaxed) => return Err(Fail::new("cancelled", "Stopped")),
                Err(TryLockError::WouldBlock) => thread::sleep(Duration::from_millis(80)),
            }
        }
    }

    /// The chapter's key ideas, written by the AI the first time.
    fn ideas(&self, ai: &Ai, chapter: i64, stop: &AtomicBool) -> Answer<Vec<store::Idea>> {
        let _turn = self.turn(stop)?;
        let ready = self.store().ideas(chapter)?;
        if !ready.is_empty() {
            return Ok(ready);
        }
        let pages = self.store().chapter_pages(chapter)?;
        let (ideas, follow_up) = study::key_ideas(ai, &pages, stop)?;
        let mut store = self.store();
        store.set_ideas(chapter, &ideas, &follow_up)?;
        Ok(store.ideas(chapter)?)
    }

    fn material(&self, chapter: i64) -> Answer<String> {
        Ok(self.store().chapter_pages(chapter)?.into_iter().map(|p| p.1).collect::<Vec<_>>().join("\n"))
    }

    /// Copying the simple version counts as copying too.
    fn copied(&self, chapter: i64, text: &str, material: &str) -> Answer<bool> {
        let simple = self.store().chapter_simple(chapter)?;
        let simple = simple.iter().filter_map(|s| serde_json::from_str::<Simple>(s).ok()).map(|s| s.words());
        Ok(std::iter::once(material.to_string()).chain(simple).any(|source| rules::copied(text, &source)))
    }
}

#[derive(Serialize)]
struct Overview {
    today: NaiveDate,
    ai: Option<Ai>,
    courses: Vec<Course>,
}

#[tauri::command(async)]
fn overview(app: State<App>) -> Answer<Overview> {
    let store = app.store();
    store.roll(today())?;
    Ok(Overview {
        today: today(),
        ai: store.ai(),
        courses: store.courses(today())?,
    })
}

#[tauri::command(async)]
fn find_ai() -> Vec<Found> {
    ai::find()
}

/// What is left of the plan. Nothing is saved.
#[tauri::command(async)]
fn usage(name: String) -> Answer<Vec<usage::Limit>> {
    usage::read(&name)
}

/// The models this AI offers. Nothing is saved.
#[tauri::command(async)]
fn models(name: String) -> Answer<Vec<models::Model>> {
    models::list(&name)
}

#[tauri::command(async)]
fn set_ai(app: State<App>, ai: Ai) -> Answer<()> {
    if !ai.valid() {
        return Err(no("That AI setting isn't supported."));
    }
    Ok(app.store().set_ai(&ai)?)
}

/// Tells what kind of file this is: pdf, docx, or md. The content counts first, then the name.
fn kind_of(path: &Path, bytes: &[u8]) -> Answer<&'static str> {
    let ending = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
    if bytes[..bytes.len().min(1024)].windows(5).any(|w| w == b"%PDF-") {
        Ok("pdf")
    } else if bytes.starts_with(&[0xD0, 0xCF, 0x11, 0xE0]) {
        Err(no(
            "This Word file is from an old version or has a password. Save it as a .docx without a password first.",
        ))
    } else if ending == "docx" && bytes.starts_with(b"PK") {
        Ok("docx")
    } else if ending == "md" || ending == "markdown" {
        Ok("md")
    } else {
        Err(no("Sinaunen can read PDF, Word (.docx), and Markdown files."))
    }
}

/// Copies a file into the app's own folder, so the course keeps working if the original moves.
#[tauri::command(async)]
fn import_file(app: State<App>, path: String) -> Answer<(i64, String, &'static str)> {
    let path = Path::new(&path);
    let bytes = fs::read(path).map_err(|_| no("That file couldn't be opened."))?;
    let kind = kind_of(path, &bytes)?;
    let drafts = app.store().drafts()?;
    for old in drafts {
        app.remove(old)?;
    }
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let id = app.store().new_draft(&name)?;
    fs::write(app.files.join(format!("{id}.{kind}")), bytes)?;
    Ok((id, name, kind))
}

#[tauri::command(async)]
fn read_file(app: State<App>, course: i64) -> Answer<Response> {
    let file = app.copies(course).into_iter().find(|f| f.exists());
    let bytes = file.and_then(|f| fs::read(f).ok());
    Ok(Response::new(bytes.ok_or_else(|| no("The file of this course is missing."))?))
}

/// A picture that a Markdown file shows, as a data address. It has to be in the same folder or below it.
fn picture_near(file: &Path, src: &str) -> Option<String> {
    let folder = file.parent()?.canonicalize().ok()?;
    let picture = folder.join(src).canonicalize().ok()?;
    if !picture.starts_with(&folder) || picture.metadata().ok()?.len() > 20_000_000 {
        return None;
    }
    let bytes = fs::read(picture).ok()?;
    let kind = match bytes.as_slice() {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [0xFF, 0xD8, 0xFF, ..] => "jpeg",
        [b'G', b'I', b'F', b'8', ..] => "gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "webp",
        _ => return None,
    };
    Some(format!("data:image/{kind};base64,{}", BASE64_STANDARD.encode(bytes)))
}

#[tauri::command(async)]
fn nearby_picture(path: String, src: String) -> Answer<String> {
    picture_near(Path::new(&path), &src).ok_or_else(|| no("This picture couldn't be loaded."))
}

/// One page of a Word or Markdown course. Empty for a PDF.
#[tauri::command(async)]
fn sheet(app: State<App>, course: i64, page: u32) -> Answer<Option<String>> {
    Ok(app.store().sheet(course, page)?)
}

#[tauri::command(async)]
fn make_plan(app: State<App>, course: i64, pages: Vec<String>, sheets: Vec<String>, minutes: u32, weekdays: Vec<u8>) -> Answer<()> {
    if app.store().status(course)? != "draft" {
        return Err(no("This course has already started."));
    }
    if weekdays.is_empty() || weekdays.iter().any(|d| !(1..=7).contains(d)) {
        return Err(no("Choose at least one study day."));
    }
    if pages.iter().map(|p| p.trim().len()).sum::<usize>() < 200 {
        return Err(no(if sheets.is_empty() {
            "This PDF has no text to read. It may be a scan, and scans aren't supported yet."
        } else {
            "This file has too little text to study."
        }));
    }
    if !sheets.is_empty() && sheets.len() != pages.len() {
        return Err(no("This file couldn't be read. Try adding it again."));
    }
    let (ai, stop) = (app.ai()?, app.new_stop());
    let (name, chapters) = study::outline(&ai, &pages, minutes, &stop)?;
    let mut store = app.store();
    store.fill_draft(course, &name, minutes, &weekdays, &pages, &chapters)?;
    store.set_sheets(course, &sheets)?;
    Ok(store.reschedule(course, today())?)
}

#[tauri::command(async)]
fn start_course(app: State<App>, course: i64) -> Answer<()> {
    let store = app.store();
    if store.has_active()? {
        return Err(no("End the course you're taking first."));
    }
    Ok(store.activate(course, today())?)
}

/// Ends a course early. It can be resumed later. Passing the final exam is what finishes a course.
#[tauri::command(async)]
fn end_course(app: State<App>, course: i64) -> Answer<()> {
    Ok(app.store().close(course, today())?)
}

#[tauri::command(async)]
fn delete_course(app: State<App>, course: i64) -> Answer<()> {
    if app.store().status(course)? == "active" {
        return Err(no("End this course before deleting it."));
    }
    app.remove(course)
}

#[tauri::command(async)]
fn prepare(app: State<App>, chapter: i64) -> Answer<()> {
    if app.store().is_open(chapter)? {
        app.ideas(&app.ai()?, chapter, &AtomicBool::new(false))?;
    }
    Ok(())
}

#[derive(Serialize)]
struct SimplePage {
    by_ai: String,
    #[serde(flatten)]
    content: Simple,
}

/// The simple version of a page that was made before, if there is one.
#[tauri::command(async)]
fn simple_page(app: State<App>, course: i64, page: u32) -> Answer<Option<SimplePage>> {
    let saved = app.store().simple(course, page)?;
    Ok(saved.and_then(|(by_ai, content)| {
        Some(SimplePage {
            by_ai,
            content: serde_json::from_str(&content).ok()?,
        })
    }))
}

/// Writes the simple version of a page, or a new one. `image` is a JPEG in base64, or empty when there is nothing to see.
/// `figures` are the places of the pictures on the page.
#[tauri::command(async)]
fn simplify_page(app: State<App>, course: i64, page: u32, image: String, figures: Vec<[f64; 4]>) -> Answer<SimplePage> {
    let (chapter, title) = app.store().reached(course, page)?.ok_or_else(|| no("This page opens with its chapter."))?;
    let pages = app.store().chapter_pages(chapter)?;
    let text = |n: u32| pages.iter().find(|p| p.0 == n).map_or("", |p| p.1.as_str());
    let image = BASE64_STANDARD.decode(image).map_err(|_| no("This page couldn't be read."))?;
    let old = app.store().simple(course, page)?.and_then(|s| serde_json::from_str(&s.1).ok());
    let ai = app.ai()?;
    let stop = app.stop_simple.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let content = simplify::simplify(
        &ai,
        &simplify::Page {
            chapter: &title,
            before: text(page.saturating_sub(1)),
            text: text(page),
            image: Some(image.as_slice()).filter(|i| !i.is_empty()),
            figures: &figures,
        },
        old.as_ref(),
        &stop,
    )?;
    app.store().set_simple(course, page, ai.title(), &serde_json::to_string(&content)?)?;
    Ok(SimplePage {
        by_ai: ai.title().into(),
        content,
    })
}

#[tauri::command]
fn stop_simplify(app: State<App>) {
    let mut now = app.stop_simple.lock().unwrap_or_else(|e| e.into_inner());
    now.store(true, Ordering::Relaxed);
    // Pages asked for after this start with a fresh one.
    *now = Arc::default();
}

/// While the book is closed, the learner explains from memory.
#[tauri::command(async)]
fn close_book(app: State<App>, chapter: i64, closed: bool) -> Answer<()> {
    Ok(app.store().close_book(chapter, closed)?)
}

#[tauri::command(async)]
fn progress(app: State<App>) -> Answer<Progress> {
    Ok(app.store().progress(today())?)
}

#[tauri::command(async)]
fn save_note(app: State<App>, chapter: i64, text: String) -> Answer<()> {
    Ok(app.store().save_note(chapter, &text)?)
}

#[tauri::command(async)]
fn save_draft(app: State<App>, chapter: i64, text: String) -> Answer<()> {
    Ok(app.store().save_draft(chapter, &text)?)
}

#[tauri::command(async)]
fn check(app: State<App>, chapter: i64, text: String) -> Answer<Attempt> {
    if !app.store().is_open(chapter)? {
        return Err(no("This chapter isn't open right now."));
    }
    let text = text.trim();
    if text.chars().count() > 20_000 {
        return Err(no("That's longer than 20,000 characters. Try a shorter explanation."));
    }
    app.store().save_draft(chapter, text)?;
    let (ai, stop, material) = (app.ai()?, app.new_stop(), app.material(chapter)?);
    let graded = app
        .ideas(&ai, chapter, &stop)
        .and_then(|ideas| study::grade(&ai, &material, &ideas, text, &stop));
    let (results, term) = graded.inspect_err(|e| {
        if e.kind != "cancelled" {
            let _ = app.store().pause_today(chapter, today());
        }
    })?;
    let outcome = match study::is_pass(&results) {
        false => "again",
        true if app.copied(chapter, text, &material)? => "follow_up",
        true => "passed",
    };
    let store = app.store();
    let id = store.add_attempt(chapter, today(), text, &ai.label(), outcome, &results, &term)?;
    Ok(store.attempt(id)?)
}

#[tauri::command]
fn stop(app: State<App>) {
    app.stop.lock().unwrap_or_else(|e| e.into_inner()).store(true, Ordering::Relaxed);
}

#[tauri::command(async)]
fn claim(app: State<App>, attempt: i64, idea: i64, sentence: String) -> Answer<Attempt> {
    let mut a = app.store().attempt(attempt)?;
    if a.outcome != "again" || !app.store().is_open(a.chapter_id)? {
        return Err(no("This check is already closed."));
    }
    let ideas = app.store().ideas(a.chapter_id)?;
    let idea = ideas.iter().find(|i| i.id == idea).ok_or_else(|| no("That idea isn't part of this chapter."))?;
    let material = app.material(a.chapter_id)?;
    study::look_again(&app.ai()?, &material, idea, &a.text, &sentence, &mut a.results)?;
    if study::is_pass(&a.results) {
        a.outcome = if app.copied(a.chapter_id, &a.text, &material)? {
            "follow_up"
        } else {
            "passed"
        }
        .into();
    }
    app.store().update_attempt(&a, today())?;
    Ok(a)
}

/// The answer to the extra question for copied text. It has to be there, but it is never marked wrong.
#[tauri::command(async)]
fn answer(app: State<App>, attempt: i64, text: String) -> Answer<Attempt> {
    let store = app.store();
    let mut a = store.attempt(attempt)?;
    if a.outcome != "follow_up" || !store.is_open(a.chapter_id)? {
        return Err(no("This check is already closed."));
    }
    if text.split_whitespace().count() < 8 {
        return Err(no("Good start. Say a bit more about why."));
    }
    a.answer = text.trim().into();
    a.outcome = "passed".into();
    store.update_attempt(&a, today())?;
    Ok(a)
}

#[tauri::command(async)]
fn history(app: State<App>, chapter: i64) -> Answer<Vec<Attempt>> {
    Ok(app.store().history(chapter)?)
}

#[tauri::command(async)]
fn exam(app: State<App>, course: i64) -> Answer<Option<Exam>> {
    Ok(app.store().exam(course)?)
}

/// Continues the exam that is open, or writes a new one.
#[tauri::command(async)]
fn start_exam(app: State<App>, course: i64) -> Answer<Exam> {
    let gone = || no("This exam isn't open right now.");
    let (ai, stop) = (app.ai()?, app.new_stop());
    let _turn = app.turn(&stop)?;
    let (topics, asked) = {
        let store = app.store();
        if !store.exam_is_open(course)? {
            return Err(gone());
        }
        match store.exam(course)? {
            Some(e) if e.status == "open" => return Ok(e),
            Some(e) if !e.all_reviewed() => return Err(no("Review the chapters from your last exam first.")),
            _ => (exam::choose(store.topics(course)?), store.asked(course)?),
        }
    };
    let questions = exam::write(&ai, &topics, &asked, &stop)?;
    let mut store = app.store();
    store.add_exam(course, today(), &ai.label(), &questions)?;
    store.exam(course)?.ok_or_else(gone)
}

#[tauri::command(async)]
fn save_reply(app: State<App>, question: i64, text: String) -> Answer<()> {
    Ok(app.store().save_reply(question, &text)?)
}

/// Code marks the choices. The AI marks the written answers, and looks twice before the exam is failed.
#[tauri::command(async)]
fn hand_in(app: State<App>, course: i64) -> Answer<Exam> {
    let gone = || no("This exam isn't open right now.");
    let (ai, stop) = (app.ai()?, app.new_stop());
    let _turn = app.turn(&stop)?;
    let (open, replies) = {
        let store = app.store();
        let open = store.exam(course)?.filter(|e| e.status == "open").ok_or_else(gone)?;
        if !store.exam_is_open(course)? {
            return Err(gone());
        }
        let replies = store.replies(open.id)?;
        (open, replies)
    };
    let (choices, written): (Vec<_>, Vec<_>) = replies.iter().filter(|r| !r.1.reply.trim().is_empty()).partition(|r| r.0 == "choice");
    let mut right: HashSet<i64> = choices.iter().filter(|r| r.1.reply == r.1.expected).map(|r| r.1.id).collect();
    let mut left: Vec<&exam::Reply> = written.iter().map(|r| &r.1).collect();
    for _ in 0..2 {
        right.extend(exam::mark(&ai, &left, &stop)?);
        left.retain(|r| !right.contains(&r.id));
        if right.len() >= open.need {
            break;
        }
    }
    let mut store = app.store();
    store.finish_exam(&open, &right, &ai.label(), today())?;
    store.exam(course)?.ok_or_else(gone)
}

#[tauri::command(async)]
fn review(app: State<App>, course: i64, chapter: i64) -> Answer<Exam> {
    let store = app.store();
    let mut exam = store.exam(course)?.ok_or_else(|| no("There is no exam to review."))?;
    if !exam.reviewed.contains(&chapter) {
        exam.reviewed.push(chapter);
        store.set_reviewed(exam.id, &exam.reviewed)?;
    }
    Ok(exam)
}

#[tauri::command(async)]
fn mark_seen(app: State<App>, course: i64) -> Answer<()> {
    Ok(app.store().mark_seen(course)?)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Waiting::default())
        .setup(|app| {
            let home = match env::var_os("SINAUNEN_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            let files = home.join("courses");
            fs::create_dir_all(&files)?;
            let store = Store::open(Connection::open(home.join("sinaunen.db"))?)?;
            app.manage(App {
                store: Mutex::new(store),
                files,
                writing: Mutex::new(()),
                stop: Mutex::default(),
                stop_simple: Mutex::default(),
            });
            // No bar from the system: the app draws its own buttons, so the window looks like one piece.
            // On a Mac the system keeps its three buttons and the app fills the space behind them.
            let window = WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?;
            #[cfg(target_os = "macos")]
            let window = window.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
            #[cfg(not(target_os = "macos"))]
            let window = window.decorations(false);
            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            overview,
            find_ai,
            usage,
            models,
            set_ai,
            import_file,
            read_file,
            nearby_picture,
            sheet,
            make_plan,
            start_course,
            end_course,
            delete_course,
            prepare,
            simple_page,
            simplify_page,
            stop_simplify,
            close_book,
            progress,
            save_note,
            save_draft,
            check,
            stop,
            claim,
            answer,
            history,
            exam,
            start_exam,
            save_reply,
            hand_in,
            review,
            mark_seen,
            update::find_update,
            update::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sinaunen");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_are_recognised_by_what_is_inside() {
        let kind = |name: &str, bytes: &[u8]| kind_of(Path::new(name), bytes).ok();
        assert_eq!(kind("book.PDF", b"%PDF-1.7"), Some("pdf"));
        assert_eq!(kind("Notes.DOCX", b"PK\x03\x04"), Some("docx"));
        assert_eq!(kind("notes.md", b"# Hi"), Some("md"));
        assert_eq!(kind("old.doc", &[0xD0, 0xCF, 0x11, 0xE0]), None);
        assert_eq!(kind("fake.docx", b"hello"), None);
        assert_eq!(kind("slides.pptx", b"PK\x03\x04"), None);
    }

    #[test]
    fn a_markdown_file_only_gets_pictures_from_its_own_folder() {
        let dir = tempfile::tempdir().unwrap();
        let notes = dir.path().join("notes");
        fs::create_dir_all(notes.join("img")).unwrap();
        fs::write(notes.join("img/a.png"), b"\x89PNG....").unwrap();
        fs::write(dir.path().join("private.png"), b"\x89PNG....").unwrap();
        fs::write(notes.join("text.png"), b"not a picture").unwrap();
        let find = |src: &str| picture_near(&notes.join("a.md"), src);
        assert!(find("img/a.png").unwrap().starts_with("data:image/png;base64,"));
        assert!(find("./img/a.png").is_some());
        assert_eq!(find("../private.png"), None);
        assert_eq!(find(&dir.path().join("private.png").to_string_lossy()), None);
        assert_eq!(find("text.png"), None);
        assert_eq!(find("missing.png"), None);
    }
}
