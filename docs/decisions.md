# Decisions

The choices that shape Sinaunen, and why. When one changes, we update it here.

**Desktop app, not a website.** The app runs the AI program on your own computer, and a website can't do that. It also means no server to pay for and no account to make.

**Tauri, Rust, and React.** Tauri apps are small because they use the web view that the system already has. React and TypeScript are familiar to many people, which makes it easier to contribute.

**Bring your own AI.** The app is free, so it can't pay for everyone's AI. Many people already have a Claude or ChatGPT plan. Sinaunen runs their own Claude Code CLI or Codex CLI, unchanged, and never reads the sign-in. In October 2026, [Anthropic's help page](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan) said that `claude -p` and third-party apps count toward the normal plan limits. We found no similar page from OpenAI. Neither company has approved Sinaunen, and their rules can change. If they do, we will adapt the app.

**Explaining is the only way forward.** There is no skip button. Explaining shows gaps that rereading hides. Hints ask a question and never give the answer.

**The book closes while you explain.** With the page in view, it is easy to copy without noticing. From memory, you find out what you really know. After a check, the chapter opens again, with feedback on what to read first.

**AI judges ideas, code decides.** Asking an AI "did they understand it?" gives a different answer each time. Asking about one key idea at a time, with a quote as proof, is steadier. The pass rule lives in code, where everyone can read and test it.

**When in doubt, help the learner.** A wrong "not yet" hurts motivation more than a wrong "passed". So failed ideas get a second look, and you can point at the sentence that explains an idea.

**Copying gets a question, not a no.** Text taken from the chapter can still mean that you understood it. One short question is enough to show it. An answer is required, but it is not graded.

**Show the real page.** Diagrams, formulas, and images are part of the lesson. A rewritten version could lose them or add mistakes, so the original always comes first.

**One course at a time.** Starting is easy and finishing is hard. You can end a course and resume it later.

**Only today's chapter is open.** You can go back to earlier chapters at any time, but not ahead of the one you're explaining.

**Chapters passed early turn their own day green.** If you pass three chapters today, the next two days are already done.

**The limits come from the AI programs, not from your sign-in.** Some apps read the saved sign-in token and ask the company's server directly. That shows the same numbers, but then the app handles a secret. We ask the program you already trust, even though it takes a few seconds longer.

**Word and Markdown files get our own pages.** Copying Word's exact layout is hard and often looks wrong. So we keep what matters for reading: headings, lists, tables, and pictures. Equations and charts from Word are lost, so the app says so and suggests a PDF.

**The original next to the simple version.** An AI explanation can leave something out or get it wrong. So the book stays the source, and the simple version is a helper for a hard chapter. Its pictures are cut from the book itself, because a redrawn picture can be wrong.

**The exam asks new questions.** Everyone who reaches it has already explained every idea. So the exam puts those ideas into new situations instead of asking for the same explanation again.

**A failed exam sends you back to the weak chapters only.** You see which questions you missed, but not the answers, because the next exam should still show what you know.

**Icons for tools, words for steps.** The menu and the reading tools are icons, and their names appear when you point at them. Buttons that move you forward or back keep their words, so nobody has to guess.

**No system title bar.** The window has its own small buttons on Windows and Linux, so the app looks like one piece. A Mac keeps its own buttons.

**Quiet screens, one big moment.** The app is dark and plain, so the chapter is the main thing you see. The celebration after a passed chapter is the exception. People who turn on reduced motion get still screens.

**Updates download by themselves, but you choose when to restart.** An app that closes by itself could interrupt an explanation. So the download is quiet, and the restart is one button.

**MIT license.** Anyone can use, change, and share the app.
