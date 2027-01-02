# How it works

Sinaunen is a [Tauri](https://tauri.app) app. React draws the screens, and Rust does everything that touches files, the database, or the AI.

```mermaid
flowchart LR
  screens["Screens (React)"] -- commands --> core["Core (Rust)"]
  core --> db[("SQLite + your files")]
  core -- "runs, one question at a time" --> ai["Claude Code CLI or Codex CLI"]
  screens -- "PDF.js" --> pages["PDF pages and their text"]
```

## From file to plan

1. The app copies the file into its own folder. For a PDF, PDF.js reads the text of every page. A Word or Markdown file has no fixed pages, so the app makes clean pages of its own, about one printed page each.
2. The AI receives the text with page numbers and returns chapters: a title, a first and last page, and a reading time.
3. The code cleans up the answer, because an AI can return overlapping or impossible pages. Then it gives every chapter a day.

## From explanation to green square

```mermaid
flowchart TD
  read[Read the chapter] --> closed[Close the book]
  closed --> explain[Explain it from memory]
  explain --> check["AI marks each key idea:<br>covered, partial, missing, or wrong"]
  check --> proof{"Is the quoted proof<br>really in the text?"}
  proof -- no --> missing[That idea counts as missing]
  proof -- yes --> rule{"Do the results<br>meet the pass rule?"}
  missing --> rule
  rule -- no --> second["Second look at the<br>ideas that failed"]
  second --> final{Enough now?}
  final -- no --> hints[Hints and pages to read again]
  hints --> read
  rule -- yes --> copied{"Copied from<br>the chapter?"}
  final -- yes --> copied
  copied -- yes --> question[One question to answer]
  question --> passed[Passed, the next chapter opens]
  copied -- no --> passed
```

- **The book stays closed** while you explain, also when you leave and come back. It opens again after the check. You can open it earlier, but that clears your text.
- **Key ideas** are written once for each chapter. Each one needs a quote that really exists in the material, or it is dropped. Every try is judged against the same list.
- **The pass rule is code, not AI.** No idea may be wrong, every required idea must be at least partly there, and 70% of the required ideas must be fully covered.
- **A second look can only help.** When two checks disagree, the better result counts.
- **Copied text** means that at least 20 words and 60% of the explanation appear in the same order in the chapter.

## Simplify

1. **You ask for it, one chapter at a time.** The page you are on comes first, and two pages are made at the same time. The original stays next to it.
2. **AI gets each page as text and as a picture,** so it can also explain a diagram or a chart.
3. **Code finds the pictures on the page, and AI chooses which ones help.** The app then cuts them from your file. They are never redrawn.
4. **Code checks the drawings.** If AI adds a chart and a number isn't in the page's text, the chart says "Read from the picture" or "Example numbers".
5. **Every finished page is saved,** so opening it again costs nothing. It stops when you press Stop, go back to your plan, or reach a limit, and continues later with the pages that are left.

Your own explanation is still checked against the original. Copying the simple version counts as copying.

## The final exam

1. **Code picks the ideas.** It spreads up to 15 questions over the chapters. In a new exam, the ideas you missed come first.
2. **AI writes one question for each idea:** multiple choice, a short answer, or a small explanation. Code drops questions that are broken or were asked before.
3. **You answer.** Every answer is saved at once, so you can close the app and continue later. The right answers never reach the screen.
4. **Code marks the choices, and AI marks the written answers.** If you would fail, the AI looks at the wrong ones a second time.
5. **You pass with 70% right.** If not, the chapters with a wrong answer have to be read again before a new exam opens.

## The daily squares

| Square | Meaning |
| --- | --- |
| Green | The chapter planned for that day is passed, even if you passed it early |
| Yellow | You tried that day but did not pass yet |
| Red | You did not study on a planned day |

After a missed day, the rest of the plan moves back. A day on which the AI itself failed is never red or yellow. The final exam has a day too, but it is never missed: it moves along until you take it.

## Running the AI safely

Links, styles and scripts are removed from Word and Markdown files before a page is saved. A Markdown file only gets pictures from its own folder, never from the internet.

A file can contain text that tries to give the AI orders. So the AI gets nothing it could misuse, and each question runs in a new, empty folder. Answers must fit a fixed JSON shape, and the code checks them before it uses them.

- **Claude Code** starts without tools. The only one left is the one it answers with.
- **Codex** has many tools by default, such as a shell, web search, and the apps connected to ChatGPT. Its read-only sandbox doesn't cover all of them. So Sinaunen asks Codex for its list of features and turns off every one that reaches outside the question. If that list can't be read, nothing is sent. The sandbox stays on as a second lock.

A new version of Codex can add a tool under a name that Sinaunen doesn't know. If you study a file from a source you don't trust, Claude Code is the safer choice. [Security](../SECURITY.md) lists what is protected and what isn't.

## How much of the plan is left

The app shows the limits of the AI you are using. It asks the program itself, and no prompt is needed, so looking doesn't use any of the plan.

- **Codex:** `codex app-server` has a request for the limits.
- **Claude Code:** `claude -p "/usage"` prints a report.

The app reads the numbers when it opens, after each use of the AI, when you come back to the window after a few minutes, and when you press Refresh. They are not saved. Claude Code marks its report as experimental, so a new version can change it. If the app can't read the numbers, it says so and never guesses.

## New versions

When the app opens, and at most twice a day after that, it reads `latest.json` from the newest release on GitHub. If that version is newer, the app downloads it and checks its signature. A file that wasn't signed with the project's key is thrown away.

Nothing is installed until you press "Restart to update". The button is hidden during a study session, an exam, and while a plan is being made. An app that you run from the source code never updates itself.

## Which models you can choose

The list also comes from the AI program, without a prompt, so new models appear when you update it.

- **Codex:** `codex app-server` has a request for the models.
- **Claude Code:** it sends its models when a `claude -p` session starts, before any question.

If you choose the default model, the app saves no name. A newer default is then used as soon as the program has one. Codex also offers an effort level that starts extra AIs. The app leaves it out, because it could use up a plan quickly.
