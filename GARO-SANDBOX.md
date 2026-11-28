# GARO Sandbox

Find it under **Apps** in the sidebar (Apps also holds Betalytica, which is hidden for accounts under 18).

An in-browser code editor and runner built into GARO AI. Open it from the sidebar (**Sandbox**) or from the **▶ Sandbox** button on any runnable code block in a chat. Nothing is sent to a server: code runs on the user's own device.

## What it does
- Multi-file projects (up to 60 files), tabs, file tree, drag-and-drop import, zip export.
- Syntax highlighting, line numbers, auto-indent, bracket pairing, find, command palette.
- Console, live web preview, and stdin Input tabs. Stop button for runaway code.
- 9 starter templates, auto-saved projects, share links, settings, mobile layout (Files / Code / Output tabs).
- **Ask Garo** is a live prompt panel inside the Sandbox. Type "build a landing page" or "fix the errors": Garo writes the files straight into the project, runs them, and shows what changed with an **Undo** button. It sees your current files and console errors, so follow-ups like "make the heading blue" work. A starter project is replaced instead of mixed. You can switch auto-run off. (Menu ⋯ → palette: "Discuss this code in the main chat" still sends code to the chat box.)
- **From chat:** any project Garo builds in a new chat or a group chat has a **🧪 Open in Sandbox** button next to Preview and Download (also inside the Preview window). It opens all the files, runs them, and opens Ask Garo for changes.

## Languages and how each runs
| Language | Runs how |
|---|---|
| HTML / CSS / JS (web) | Live preview in a sandboxed iframe |
| JavaScript | Web Worker inside an isolated iframe; 15 s timeout; `input()`-style stdin supported |
| Python | Pyodide 0.26.4 (loads from CDN on first use; boot up to 120 s, run up to 45 s) |
| SQL | sql.js (SQLite in WebAssembly, from CDN) |
| Markdown / JSON | Rendered / validated and pretty-printed |
| C, C++, Java, Go, Rust… | Highlighted and editable, but **cannot run** (needs a compiler server) |

## Keyboard shortcuts
- `Ctrl/Cmd+Enter` run  ·  `Ctrl+Shift+P`, `F1` or `Ctrl+K` command palette
- `Ctrl+F` find  ·  `Ctrl+S` save  ·  `Tab` / `Shift+Tab` indent / outdent

## Security model
- User code never runs on the app's origin. JS/Python run in a Worker created inside an iframe with `sandbox="allow-scripts"` (opaque origin).
- Web preview iframe has no `allow-same-origin`; there is no "open preview in new tab".
- Shared links never auto-run.

## Storage and sharing
- Projects are stored in the browser (localStorage). Clearing site data deletes them; export a zip to back up.
- A share link holds the code itself (deflate-compressed in the URL hash). Anyone with the link can read it.
- Limits: 400 KB per text file, 1.5 MB per binary file.

## Extending
Everything lives in the `Sandbox` IIFE in `index.html`: add a language in `SPEC.LANG` and `SPEC.RULES` (highlighting), and a runner branch in `target()`; add a template to `TPL`.
Inside any inline script text, write `</script>` as `<\/script>`.

## Known limits
Python and SQL need internet on first use and were not testable in the build environment. Compiled languages cannot run.

## Ask Garo: the prompt field, topic marquee and follow-ups
- The field at the top of the Sandbox is the prompt box. Type what you want and press **Ask Garo** (or Enter): the Garo chat panel opens and your message is sent.
- After the first reply Garo names the conversation. That topic scrolls under a small "stage light" in the same field, moving from right to left like an HTML marquee. Tap the field to type again.
- It is one continuing conversation per project, saved with the project. Garo sees your latest files and console errors, and changes only what you ask, using search-and-replace edits instead of rebuilding files. Each change can be undone.
- Every Garo message has a speaker button that reads it aloud (the browser's own voice; nothing extra is sent).
- Rename a project from the ⋯ menu.
