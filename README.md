# Forma

**A local-first study tracker and personal AI tutor for macOS.** Turn a goal into a learning plan, practice with your own materials, and keep the notes and progress from each lesson together.

[Quick start](#quick-start) · [Руководство на русском](docs/GUIDE.ru.md) · [Roadmap](docs/ROADMAP.md) · [MIT license](LICENSE)

> **Forma source · 0.9.2** — Apple Silicon, Russian-language interface. Try the demo without an AI account.

**Published Mac build (0.9.2):** [DMG](https://github.com/drusak1/forma/releases/download/v0.9.2/Forma-0.9.2-macOS-arm64.dmg) · [ZIP](https://github.com/drusak1/forma/releases/download/v0.9.2/Forma-0.9.2-macOS-arm64.zip) · [SHA-256 checksums](https://github.com/drusak1/forma/releases/download/v0.9.2/SHA256SUMS.txt) · [Release notes](https://github.com/drusak1/forma/releases/tag/v0.9.2)

**macOS security:** this build uses an ad-hoc signature, not an Apple Developer ID, and is not notarized. macOS may block it. Verify the source and checksum before opening. If in doubt, build from source instead.

![Forma's demo dashboard, with the next lesson, weekly study goals and time by day](docs/design/today.png)

## From a goal to the next lesson

Say you want to get better at technical interviews. You solve a problem on your own, then need a hint to debug the second one. Forma can record that difference, keep the explanation with the subject, and schedule a fresh attempt. Completing the lesson and mastering the topic are tracked separately.

- **Move to a new Mac.** Profile → Backups can create a standalone, unencrypted copy with study attachments and PDF files. Use a protected disk outside Git. Only restore trusted copies to an empty local profile. Sign in again on the new device.
- **Import materials from Obsidian.** On a subject with a plan, select a folder and review proposed lesson matches and roles before linking local Markdown, text and short PDFs. No vault writes, model requests or book indexing during import.
- **Rehearse an interview.** Try ten three-question scenarios across coding, ML, system design, behavioral and language practice. Choose strict or guided mode, pause and resume, then compare your answers with the criteria or request AI feedback with checked quotations.
- **Experiment in context.** Predict gradient descent behaviour, step through a sliding window, or practise a missing word from a tutor reply or article. Return to the exact quote and open DOI or arXiv identifiers found in the source text. The local exercises do not call a model or change mastery.
- **Plan a realistic week.** Set days per subject and daily time limits. Preview a local schedule around reviews and recorded time, move individual sessions, and confirm before anything changes. Planned minutes never count as study time.
- **Adjust the tutor.** Inspect the next teaching approach, ask for a different explanation once or set a subject preference. Compare session latency and reported token counts without extra model calls.
- **Stay in the lesson.** Toggle the lesson sidebar to check time, milestones, attempts and open mistakes. Jump to the original answer, open topic files, or inspect the graph without leaving your draft.
- **Plan a course.** Start with a goal. Add topics manually or review an AI-generated plan. Preview suggested prerequisites and their reasons. Each topic links to evidence, review tasks, articles and the latest notes. Start practice from a selected passage or try a local interactive experiment.
- **Study with a tutor.** Keep separate conversations, teaching preferences and materials for each subject. Ask about a formula, paste a solution from your IDE or practice a language in writing.
- **Save what you learned.** Keep lesson summaries, Markdown notes and interactive HTML lessons in a per-subject library. Open saved HTML in a browser offline. Try the [sliding window lab](docs/examples/window-lab.html) locally: change the input and find a counterexample to a broken algorithm.
- **Track time and progress.** Set a goal like 30 minutes on four days per week. Use the timer or log a class with a human tutor. Compare time, days on target, lesson steps and completed topics in the calendar and activity heatmap.
- **Review your skills.** Inspect attempts, errors and supporting messages by subject. Correct the AI's conclusions and approve any lasting preferences. Choose per-role models and opt into analysis after completed tasks or only at lesson end. Analysis sends additional requests to OpenAI.
- **Choose a practice session.** Pick 15, 30 or 60 minutes. Take one optional review based on previous attempts, check the evidence or dismiss it. Preview changes to your plan and undo an unused addition.
- **Attach materials by lesson.** Choose short PDFs, Markdown or text in the plan or graph. Only lesson theory is attached automatically; problem statements, solution checks and SQLite FTS5 textbook search are separate one-turn choices. Inspect references in chat or explicitly send an image of one page. No embedding service is required.
- **Read with your tutor.** Import an accessible HTTPS page, arXiv paper, text PDF or pasted extract. Select a passage to discuss, keep your reading position and try controlled visualizations. Crossref search returns possible matches, not proof of a claim.
- **Compare progress.** Review equal 7, 30 or 90 day periods and inspect the underlying attempts. Set a default teaching style per subject or switch modes mid-lesson.
- **Review the week.** Get an on-demand or opt-in Sunday recap of progress, mistakes and next steps on Today. It uses OpenAI and stores the result in your profile. No background daemon is installed.
- **Manage your library.** Pin notes, restore earlier versions, link notes to graph topics and recover deleted notes from Forma's trash. Archive courses or conversations. Up to ten profile snapshots stay on this Mac.
- **Use your own sources.** Connect a read-only folder of Markdown notes and a Google Docs or Drive document available without sign-in. Forma refreshes the document weekly while running or on the next launch. A local Word or text file works too.

| A lesson with notes | Activity across subjects |
| --- | --- |
| ![Lesson and notes](docs/design/lesson.png) | ![Activity heatmap](docs/design/activity.png) |

## Quick start

On an Apple Silicon Mac, download the DMG above or unpack the ZIP. Quit any running copy before upgrading. Keep a backup of your Forma profile and linked Obsidian folder. Drag **Forma.app** to **Applications**. No Node.js installation is required for the packaged app.

To verify a download, run `shasum -a 256 Forma-0.9.2-macOS-arm64.dmg` in the download directory and compare the result with the matching line in `SHA256SUMS.txt`. Substitute the ZIP filename if needed.

### Build from source instead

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

- **Diary and Oura:** sleep and activity sync is optional. When folder storage is enabled, diary entries and imported Oura data are included in the unencrypted profile and daily notes. Keep the folder private. Automatic knowledge-map exports are opt-in.
- **Optional folder storage:** choose a dedicated private folder, for example inside your Obsidian vault. Forma maintains portable SQLite and JSON snapshots, a Markdown overview and linked notes. These files include conversations and drafts **in plain text**. Keep them out of public repositories. Use a single writer; this is not live multi-device sync.
- **AI requests:** the app sends relevant conversation history, goals, learning context and selected material excerpts to OpenAI. Google document refreshes contact Google. Article imports contact the selected public site; publication searches send the edited query to Crossref. Article text is stored in the study profile. Asking about a passage sends the selected text (or the current section), title, location, question, subject and goal to OpenAI. The local source paths, document connection settings and ChatGPT credentials are excluded from portable snapshots. Never attach a folder containing secrets.
- **Limitations:** a tutor can misjudge proficiency or lose track of a quotation when source excerpts change. Check important claims against the original. Study time measures timer intervals, not screen activity.

## Development

```sh
npm test             # unit and storage tests
npm run e2e          # Playwright: Electron + offline lesson labs; needs Google Chrome
npm run package:mac  # build release/Forma-darwin-arm64/Forma.app
npm run smoke        # launch that build with a disposable profile
```

The release archives include license texts in `Licenses/`. Locally built apps are ad-hoc signed, not notarized.

## What's next

Next: evaluate the graph on longer courses and test upgrades on disposable copies of existing profiles. See the [roadmap and acceptance criteria](docs/ROADMAP.md).

Feedback and contributions are welcome. For bugs, include the app version, macOS version and reproduction steps using demo data. **Do not post your database, private study material, tokens or unredacted chats.**

[Architecture](docs/ARCHITECTURE.md) · [Tutor behavior](docs/TUTOR.md) · [Russian user guide](docs/GUIDE.ru.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Forma's original code and documentation are available under the [MIT License](LICENSE). Third-party components retain their own licenses.
