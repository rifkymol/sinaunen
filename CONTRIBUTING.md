# Contributing

Bug reports, ideas, and code are all welcome.

**Found a bug?** [Open an issue](https://github.com/rifkymol/sinaunen/issues) with what you did, what you expected, and what happened. Please don't attach a PDF that you aren't allowed to share. For a security problem, follow [Security](SECURITY.md) instead.

**Want to build something bigger?** Open an issue first, so we can agree on the idea before you spend time on it. [The decisions](docs/decisions.md) explain why things are the way they are.

## Set up

Follow [Run it from the source code](README.md#run-it-from-the-source-code) in the README. To keep test data away from your own courses, set `SINAUNEN_DATA_DIR` to an empty folder before you start the app.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/screens/` | One file for each screen (React) |
| `src/motion.ts` | Animations that play once |
| `src/waiting.tsx` | Animations while something loads (the movement is in `src/styles.css`) |
| `src/icons.tsx` | The icons and the buttons that use them |
| `src/simplify.ts` | Simplifying a chapter page by page |
| `src/figures.ts` | Finding the pictures on a PDF page |
| `src/calendar.ts` | The progress squares |
| `src/document.ts` | Turning Word and Markdown files into pages |
| `src-tauri/src/rules.rs` | When a chapter is passed |
| `src-tauri/src/exam.rs` | The final exam |
| `src-tauri/src/simplify.rs` | The easier explanation of a page |
| `src-tauri/src/store.rs` | The database and the daily plan |
| `src-tauri/src/ai.rs` | Running Claude Code and Codex |
| `src-tauri/src/usage.rs` | How much of the AI plan is left |
| `src-tauri/src/models.rs` | Which models you can choose |
| `src-tauri/src/update.rs` | Getting and installing new versions |
| `src-tauri/prompts/` | What we ask the AI, and the shape of its answers |

## Before you open a pull request

```sh
npm run build
npm test
cd src-tauri
cargo fmt
cargo clippy --all-targets
cargo test
```

To make an installer for your own computer, run `npm run tauri build`. It ends up in `src-tauri/target/release/bundle`.

If you changed a prompt, try it with a real file. Write in the pull request which AI you used and what it answered.

## Make a release

Only maintainers can do this.

1. Raise `version` in `src-tauri/Cargo.toml`. The app and the installers take it from there.
2. On GitHub, open Actions, choose Release, and press "Run workflow". It builds the installers for Windows, macOS, and Linux, opens each one once, signs them for the updater, and adds them to a draft.
3. Read the draft on the releases page. When it looks right, press "Publish release". From then on, installed apps offer the new version.

The signing key is the secret `TAURI_SIGNING_PRIVATE_KEY`. Apps only accept updates that fit the public key in `src-tauri/tauri.conf.json`, so never change one without the other. If the key is lost, everyone has to install the next version by hand.
