# Forma

**A local-first study tracker and personal AI tutor for macOS.** Turn a goal into a learning plan, practice with your own materials, and keep the notes and progress from each lesson together.

[Quick start](#quick-start) · [Руководство на русском](docs/GUIDE.ru.md) · [Roadmap](docs/ROADMAP.md) · [MIT license](LICENSE)

> **Desktop preview · 0.2.2** — Apple Silicon, Russian-language interface. Build from source. Try the demo without an AI account.

![Forma's demo dashboard, with the next lesson, weekly study goals and time by day](docs/design/today.png)

## From a goal to the next lesson

Say you want to get better at technical interviews. You solve a problem on your own, then need a hint to debug the second one. Forma can record that difference, keep the explanation with the subject, and schedule a fresh attempt. Completing the lesson and mastering the topic are tracked separately.

- **Plan a course.** Start with a goal. Add topics manually or review an AI-generated plan. Explore prerequisites as an editable graph and jump into any topic.
- **Study with a tutor.** Keep separate conversations, teaching preferences and materials for each subject. Ask about a formula, paste a solution from your IDE or practice a language in writing.
- **Save what you learned.** Keep lesson summaries, Markdown notes and interactive HTML lessons in a per-subject library. Open saved HTML in a browser offline. Try the [sliding window lab](docs/examples/window-lab.html) locally: change the input and find a counterexample to a broken algorithm.
- **Track time and progress.** Set a goal like 30 minutes on four days per week. Use the timer or log a class with a human tutor. Compare time, days on target, lesson steps and completed topics in the calendar and activity heatmap.
- **Use your own sources.** Connect a read-only folder of Markdown notes and a Google Docs or Drive document available without sign-in. Forma refreshes the document weekly while running or on the next launch. A local Word or text file works too.

| A lesson with notes | Activity across subjects |
| --- | --- |
| ![Lesson and notes](docs/design/lesson.png) | ![Activity heatmap](docs/design/activity.png) |

## Quick start

Requires macOS on Apple Silicon, Xcode Command Line Tools, Node.js (tested on 22.17) and npm. The first install downloads Electron.

```sh
git clone https://github.com/drusak1/forma.git
cd forma
npm ci
npm start
```

Choose **Пока только на Mac** (local storage), then **Посмотреть пример** (demo). The demo uses sample subjects and makes no AI calls. Choose **Выйти из демо** to return to your own profile.

For your own course, choose **Создать предмет** (create subject), set a goal and optionally add materials. To use the tutor, open profile settings and choose **Continue with ChatGPT**. Forma is free; AI features require internet access and an eligible OpenAI account. Model availability and usage limits depend on that account. No developer credentials are included.

## What stays on your Mac?

Forma has no application backend. It stores study data in a local SQLite database. You can use manual plans, time tracking and saved notes without connecting an AI account.

- **Optional folder storage:** choose a dedicated private folder, for example inside your Obsidian vault. Forma maintains portable SQLite and JSON snapshots, a Markdown overview and linked notes. These files include conversations and drafts **in plain text**. Keep them out of public repositories. Use a single writer; this is not live multi-device sync.
- **AI requests:** the app sends relevant conversation history, goals, learning context and selected material excerpts to OpenAI. Google document refreshes contact Google. The local source paths, document connection settings and ChatGPT credentials are excluded from portable snapshots. Never attach a folder containing secrets.
- **Limitations:** a tutor can misjudge proficiency or lose track of a quotation when source excerpts change. Check important claims against the original. Study time measures timer intervals, not screen activity.

## Development

```sh
npm test             # unit and storage tests
npm run e2e          # Playwright: Electron + offline lesson labs; needs Google Chrome
npm run package:mac  # build release/Forma-darwin-arm64/Forma.app
npm run smoke        # launch that build with a disposable profile
```

Local builds use an ad-hoc signature and are not notarized. This repository distributes source, not a signed installer.

## What's next

First: make assessment retries reliable, keep citations stable across turns and add note version history. Next: skill-based memory, weekly coaching and guided reading of research papers with reproducible experiments. See the [roadmap and acceptance criteria](docs/ROADMAP.md).

Feedback and contributions are welcome. For bugs, include the app version, macOS version and reproduction steps using demo data. **Do not post your database, private study material, tokens or unredacted chats.**

[Architecture](docs/ARCHITECTURE.md) · [Tutor behavior](docs/TUTOR.md) · [Russian user guide](docs/GUIDE.ru.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Forma's original code and documentation are available under the [MIT License](LICENSE). Third-party components retain their own licenses.
