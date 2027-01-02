<img src="src-tauri/icons/icon.svg" alt="" width="96">

# Sinaunen

[![CI](https://github.com/rifkymol/sinaunen/actions/workflows/ci.yml/badge.svg)](https://github.com/rifkymol/sinaunen/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A desktop app that helps you finish the book you keep meaning to study. Add a PDF, Word, or Markdown file, read one chapter a day, and explain each chapter back in your own words. The next chapter opens when your explanation covers the key ideas.

*Sinaunen* is Javanese for "learn it!"

![A short demo: read a chapter, explain it back, get hints, and pass](docs/screenshots/demo.gif)

![The plan: small squares for each day, a list of chapters, and today's chapter](docs/screenshots/plan.png)

## How it works

1. **Add a PDF, Word, or Markdown file.** AI splits it into chapters that fit the time you have each day.
2. **Read today's chapter.** You see the real pages, images included. If a chapter is hard, Simplify puts an easier explanation next to every page, with the pictures it talks about. Later chapters stay locked, so there is only one thing to do.
3. **Close the book and explain it back.** Write it from memory, as if you were teaching a friend, in any language. This is the Feynman technique, a kind of [learning by teaching](https://en.wikipedia.org/wiki/Learning_by_teaching).
4. **See what's missing.** AI compares your text with the chapter's key ideas. It asks questions about the gaps instead of giving you the answer, and those questions stay next to the page when you read again.
5. **Pass, and the day turns green.** If you miss a day, the plan moves back a day.
6. **Take the final exam.** When every chapter is passed, you answer new questions about the whole book. If you don't pass yet, you only go back to the chapters you missed.

| Read | Simplify |
| --- | --- |
| ![A page of the original, with feedback from the last try next to it](docs/screenshots/read.png) | ![The original page and an easier explanation side by side, with a picture from the page](docs/screenshots/simple.png) |

The line at the bottom always shows how much of your AI plan is left, so a check doesn't stop halfway by surprise.

| Result | Final exam |
| --- | --- |
| ![Hints for the ideas that were not explained yet](docs/screenshots/result.png) | ![A question from the final exam](docs/screenshots/exam.png) |

![The full-screen moment after a chapter is passed](docs/screenshots/passed.png)

## Download

Get the installer for Windows, Mac, or Linux from the [latest release](https://github.com/rifkymol/sinaunen/releases/latest). The page also explains the warning your computer shows the first time, because the installers are not signed yet.

From version 0.2.0 on, Sinaunen downloads new versions by itself and asks you to restart. If you have version 0.1.0, install the new version over it once. Your courses stay.

You also need the [Claude Code CLI](https://code.claude.com) or the [Codex CLI](https://developers.openai.com/codex), installed and signed in with your own plan. You only need one, and you don't need the desktop app.

## Status

Early, but it works from the first page to the final exam. It is developed and tested on Windows. On macOS and Linux, the code is checked automatically, and nobody has used the app for a full course there yet.

Not done yet:

- [ ] Scanned PDFs
- [ ] Find good learning material with AI
- [ ] Explain by voice

## Run it from the source code

You need:

- [Node.js](https://nodejs.org) 22.13 or newer
- [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system
- The Claude Code CLI or the Codex CLI, as described under [Download](#download)

```sh
git clone https://github.com/rifkymol/sinaunen.git
cd sinaunen
npm install
npm run tauri dev
```

The first start takes a few minutes, because Rust builds everything once.

## Your data and your AI

- Courses, explanations, and notes are saved in one folder on your computer. They are not encrypted. Sinaunen has no account and no server of its own.
- When it opens, and at most twice a day, the app asks GitHub if there is a new version. It sends nothing about you or your courses, but GitHub sees your internet address, like any website.
- Sinaunen runs the Claude Code CLI or Codex CLI that is already on your computer, so it uses your own plan and its limits. It doesn't read your password or sign-in.
- The text of your file, pictures of the pages when you simplify a chapter, and your explanations are sent to the AI you choose. Don't add material that you aren't allowed to share with it.
- The AI gets no access to your files, the web, or your connected apps. [Security](SECURITY.md) explains what protects you and what doesn't.
- AI can be wrong. If it missed something you did explain, press **I did explain this**, point at the sentence, and it looks again.

Sinaunen is an independent project. It is not made or endorsed by Anthropic or OpenAI.

## Learn more

- [How it works inside](docs/how-it-works.md)
- [Why it is built this way](docs/decisions.md)
- [How to contribute](CONTRIBUTING.md)

## License

[MIT](LICENSE)
