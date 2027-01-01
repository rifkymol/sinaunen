mod ai;
mod plan;
mod rules;
mod store;
mod study;

use ai::{Ai, Fail, Found};
use chrono::{Local, NaiveDate};
use rusqlite::Connection;
use serde::Serialize;
use std::{
    env, fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard, TryLockError,
    },
    thread,
    time::Duration,
};
use store::{Attempt, Course, Store};
use tauri::{ipc::Response, Manager, State};

struct App {
    store: Mutex<Store>,
    files: PathBuf,
    /// Key ideas are written once per chapter, even when two screens ask for them.
    writing_ideas: Mutex<()>,
    /// Stops the plan or check that is running now.
    stop: Mutex<Arc<AtomicBool>>,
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

    fn pdf(&self, course: i64) -> PathBuf {
        self.files.join(format!("{course}.pdf"))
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
        let file = self.pdf(course);
        if file.exists() {
            fs::remove_file(file)?;
        }
        Ok(())
    }

    /// The chapter's key ideas, written by the AI the first time.
    fn ideas(&self, ai: &Ai, chapter: i64, stop: &AtomicBool) -> Answer<Vec<store::Idea>> {
        let _one_at_a_time = loop {
            match self.writing_ideas.try_lock() {
                Ok(turn) => break turn,
                Err(TryLockError::Poisoned(e)) => break e.into_inner(),
                // Another screen is writing them. The learner can still stop waiting.
                Err(TryLockError::WouldBlock) if stop.load(Ordering::Relaxed) => return Err(Fail::new("cancelled", "Stopped")),
                Err(TryLockError::WouldBlock) => thread::sleep(Duration::from_millis(80)),
            }
        };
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

#[tauri::command(async)]
fn set_ai(app: State<App>, ai: Ai) -> Answer<()> {
    if !ai.valid() {
        return Err(no("That AI setting isn't supported."));
    }
    Ok(app.store().set_ai(&ai)?)
}

/// Copies a PDF into the app's own folder, so the course keeps working if the original moves.
#[tauri::command(async)]
fn import_pdf(app: State<App>, path: String) -> Answer<(i64, String)> {
    let path = Path::new(&path);
    let bytes = fs::read(path).map_err(|_| no("That file couldn't be opened."))?;
    if !bytes[..bytes.len().min(1024)].windows(5).any(|w| w == b"%PDF-") {
        return Err(no("That isn't a PDF. Other formats will come later."));
    }
    let drafts = app.store().drafts()?;
    for old in drafts {
        app.remove(old)?;
    }
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let id = app.store().new_draft(&name)?;
    fs::write(app.pdf(id), bytes)?;
    Ok((id, name))
}

#[tauri::command(async)]
fn read_pdf(app: State<App>, course: i64) -> Answer<Response> {
    Ok(Response::new(fs::read(app.pdf(course)).map_err(|_| no("The PDF of this course is missing."))?))
}

#[tauri::command(async)]
fn make_plan(app: State<App>, course: i64, pages: Vec<String>, minutes: u32, weekdays: Vec<u8>) -> Answer<()> {
    if app.store().status(course)? != "draft" {
        return Err(no("This course has already started."));
    }
    if weekdays.is_empty() || weekdays.iter().any(|d| !(1..=7).contains(d)) {
        return Err(no("Choose at least one study day."));
    }
    if pages.iter().map(|p| p.trim().len()).sum::<usize>() < 200 {
        return Err(no("This PDF has no text to read. It may be a scan, and scans aren't supported yet."));
    }
    let (ai, stop) = (app.ai()?, app.new_stop());
    let (name, chapters) = study::outline(&ai, &pages, minutes, &stop)?;
    let mut store = app.store();
    store.fill_draft(course, &name, minutes, &weekdays, &pages, &chapters)?;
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

/// `finished` is for a course with every chapter passed. Anything else can be resumed later.
#[tauri::command(async)]
fn end_course(app: State<App>, course: i64) -> Answer<()> {
    let store = app.store();
    let done = store
        .courses(today())?
        .iter()
        .any(|c| c.id == course && c.chapters.iter().all(|x| x.passed_on.is_some()));
    Ok(store.close(course, if done { "finished" } else { "ended" }, today())?)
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
        true if rules::copied(text, &material) => "follow_up",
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
        a.outcome = if rules::copied(&a.text, &material) { "follow_up" } else { "passed" }.into();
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
fn mark_seen(app: State<App>, course: i64) -> Answer<()> {
    Ok(app.store().mark_seen(course)?)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
                writing_ideas: Mutex::new(()),
                stop: Mutex::default(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            overview,
            find_ai,
            set_ai,
            import_pdf,
            read_pdf,
            make_plan,
            start_course,
            end_course,
            delete_course,
            prepare,
            save_note,
            save_draft,
            check,
            stop,
            claim,
            answer,
            history,
            mark_seen
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sinaunen");
}
