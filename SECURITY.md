# Security

## Report a problem

Please don't open a public issue for a security problem. [Report it privately](https://github.com/rifkymol/sinaunen/security/advisories/new) instead, and say how to repeat it. One person maintains Sinaunen, so an answer can take a few days.

Only the newest version gets fixes.

## Fixed problems

**Codex had more tools than it needed (version 0.1.0, fixed in 0.2.0).** Codex kept its own tools while it read your file: reading files on your computer, searching the web, and using the apps you connected to ChatGPT, such as Gmail or Google Drive. A file with hidden instructions could have tried to misuse them. We found this ourselves and don't know of anyone who was affected. If you use Codex, install 0.2.0. Claude Code was not affected.

## What protects you

- **The AI only answers.** Claude Code gets no tools for your computer or the web. For Codex, Sinaunen turns off the shell, the web, connected apps, plugins, and the browser, and also runs it in a read-only sandbox. If your version of Codex can't do that, Sinaunen doesn't use it.
- **Your sign-in stays with the AI program.** Sinaunen only asks the program whether you are signed in. It doesn't read passwords or sign-in files.
- **Files are cleaned.** Scripts, styles, and links are removed from Word and Markdown files, and the app's window can't load anything from the internet.
- **Updates are signed.** From version 0.2.0 on, the app refuses an update that wasn't signed with the project's key.

## What doesn't

- **Your courses are not encrypted.** Anyone who can open your account on your computer can read them.
- **The AI company receives your text.** The text of your file, pictures of pages you simplify, and your explanations go to the AI you chose, under that company's rules.
- **A file can still mislead the AI.** Hidden instructions in a file could lead to a wrong plan, hint, or grade.
- **We can't control what Codex adds later.** A new version can bring a tool that Sinaunen doesn't know yet. For a file from a source you don't trust, Claude Code is the safer choice.
- **The installers have no paid certificate.** Windows and macOS show a warning. Only use files from the [releases page](https://github.com/rifkymol/sinaunen/releases).
- **No outside expert has reviewed the app.**
