# How it works

Sinaunen is a [Tauri](https://tauri.app) app. React draws the screens, and Rust does everything that touches files, the database, or the AI.

```mermaid
flowchart LR
  screens["Screens (React)"] -- commands --> core["Core (Rust)"]
  core --> db[("SQLite + PDF files")]
  core -- "runs, one question at a time" --> ai["Claude Code or Codex"]
  screens -- "PDF.js" --> pages["PDF pages and their text"]
```

## From PDF to plan

1. The app copies the PDF into its own folder. PDF.js reads the text of every page.
2. The AI receives the text with page numbers and returns chapters: a title, a first and last page, and a reading time.
3. The code cleans up the answer, because an AI can return overlapping or impossible pages. Then it gives every chapter a day.

## From explanation to green square

```mermaid
flowchart TD
  read[Read the chapter] --> explain[Explain it]
  explain --> check["AI marks each key idea:<br>covered, partial, missing, or wrong"]
  check --> proof{"Is the quoted proof<br>really in the text?"}
  proof -- no --> missing[That idea counts as missing]
  proof -- yes --> rule{"Do the results<br>meet the pass rule?"}
  missing --> rule
  rule -- no --> second["Second look at the<br>ideas that failed"]
  second --> final{Enough now?}
  final -- no --> hints[Hints and pages to read again]
  hints --> explain
  rule -- yes --> copied{"Copied from<br>the chapter?"}
  final -- yes --> copied
  copied -- yes --> question[One question to answer]
  question --> passed[Passed, the next chapter opens]
  copied -- no --> passed
```

- **Key ideas** are written once for each chapter. Each one needs a quote that really exists in the PDF, or it is dropped. Every try is judged against the same list.
- **The pass rule is code, not AI.** No idea may be wrong, every required idea must be at least partly there, and 70% of the required ideas must be fully covered.
- **A second look can only help.** When two checks disagree, the better result counts.
- **Copied text** means that at least 20 words and 60% of the explanation appear in the same order in the chapter.

## The daily squares

| Square | Meaning |
| --- | --- |
| Green | The chapter planned for that day is passed, even if you passed it early |
| Yellow | You tried that day but did not pass yet |
| Red | You did not study on a planned day |

After a missed day, the rest of the plan moves back. A day on which the AI itself failed is never red or yellow.

## Running the AI safely

A PDF can contain text that tries to give the AI orders. So each question runs in a new, empty folder. Claude Code gets no tools at all, and Codex runs in its read-only sandbox. Answers must fit a fixed JSON shape, and the code checks them before it uses them.

In the read-only sandbox, Codex can't change files but may still be able to read them. If you study a PDF from a source you don't trust, Claude Code is the safer choice.
