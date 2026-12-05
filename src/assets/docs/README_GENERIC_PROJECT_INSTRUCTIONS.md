# Generic project instructions

Reusable rules for the kind of project this template is written for. They describe **how** to work, not **where** things are: exact paths, helper names, image hosts, storage keys and commands belong in the project's own instructions file, which instantiates every rule below.

# Reuse check — mandatory before writing any code

Writing a second copy of something that already exists is a bug, not a shortcut. Before creating any file, component, helper, type, constant or route, run this check and **state the result before you start coding**.

1. **Search by concept, not just by name.** Search for the behaviour as well as the noun — the error branch, the formatter, the empty state, the wrapper, the hook, the schema. One search is never enough: try the nouns the feature uses, the verb it performs, and every folder where such a thing would live.
2. **Check every canonical home** before concluding "nothing exists":
   - the shared helpers/utils (API responses, error text, auth guards, formatting, ids, dates, domain logic),
   - the type and schema layers (response shapes, row types, schemas and their inferred input types),
   - the shared UI folder (page shell, loader, error and empty states, section headers, dialogs, form fields, hooks),
   - the integration/service layer (database pool, cache, file or image storage, third-party clients),
   - the sibling route/component for the same feature, and that feature's README.
3. **Known traps — assume the obvious building block already exists.** Error-text extraction, validation and duplicate-key responses, money/date/id formatting, auth guards, page shell and loading/error states are the recurring ones. Find the existing helper once and reuse it; never write a local copy.
4. **Two copies is a defect.** The moment a shape, response builder, row type, constant or helper is needed in a second file, move it to its shared home and import it from both — never paste it. Route files and components keep only what is used once.
5. **Record the check in your reply:** name the files you found and reused, or say plainly that nothing existed and why a new helper is justified. If you cannot name where you looked, you have not done the check.

# Know the building blocks before adding new ones

- Read how the project's shared components, helpers/utils, services and data layer already work before writing anything new.
- If a service or route layer already performs the operation, call it — do not re-derive its logic inside a component.
- Aim for code that scales, reads clearly and is reused. Writing the same function in file after file is laziness, not speed.

# Images and links — always the framework components

- Use the framework's image component (e.g. `next/image`) everywhere instead of a plain HTML `<img>` — cards, galleries, thumbnails, admin media lists, modals, all of them.
- Use the framework's link/router component for internal navigation; reserve a plain `<a>` for external links (`target="_blank"`, phone, mail, WhatsApp, anything leaving the app).
- A remote image host must be declared in the project's image configuration before use. Add it there first; never work around a missing host with a plain `<img>`.
- When the image fills a known box, give the wrapper `relative` and use fill with `sizes` and `object-cover`. When it has its own dimensions, pass width and height.
- Do not add image-element lint disables; convert the element to the framework component instead.

# Icons — never use a normal emoji

- **Never** put a normal emoji anywhere: UI copy, buttons, toasts, badges, status icons, labels, comments, commit messages, docs. Not as decoration, not as a shorthand.
- Every icon comes from the project's icon library (for example `lucide-react`), sized and coloured with utility classes like the rest of the app.
- Pick the icon that carries the meaning (pending, shipped, completed, cancelled, favourite, and so on). If no icon fits, use plain text — never an emoji or a hand-rolled inline SVG.

# Server to Client boundary — never pass a function or component

- A Server Component may only hand **plain data** to a `"use client"` component: strings, numbers, booleans, dates that serialise, plain objects and arrays. Passing an icon component, a render callback or any other function throws at runtime ("Functions cannot be passed directly to Client Components") — and the type-checker and linter will not catch it.
- So shared client components take data, not behaviour: an icon **name** that the client file resolves from its own map, or a `children` node, instead of an icon prop.
- Icons rendered inside a Server Component are fine as components; the mistake is only when the value has to cross into a Client Component.
- Symptom to recognise: the page returns `200`, then the browser console shows "Only plain objects can be passed to Client Components from Server Components" or the function error above. Fix the prop, not the page.

# Remembered UI state — read storage on open, never in a render initialiser

- Small convenience state that should survive a reload lives in `sessionStorage` under a namespaced key (`<app>:<area>:<thing>`).
- **Never read storage in a `useState` initialiser.** The component is server-rendered too, so the server (no storage) and the first client render would disagree. Initialise with the real default, then read storage in the handler that opens the surface (or in an event), and write on every change.
- Parsing and writing are wrapped in `try/catch`: blocked storage (private mode) and corrupt JSON fall back to the defaults field by field, and a failed write never breaks the UI.
- Anything that must outlive the tab (preferences, draft orders) belongs in the database behind an API, not here.

# Verification — the owner does the manual testing

- Do **not** start a dev or preview server, do **not** curl API endpoints or pages, and do **not** click through the app to test a change. That manual verification — sign-in flows, hitting APIs, smoke tests — is the owner's own work; they will do it themselves.
- Do not write throwaway scripts, temporary probes or extra test harnesses just to exercise endpoints.
- For a normal change, run only the static checks the project defines: type-check, lint on the touched files, and generated route types when routes/pages changed. The project's instructions file lists the exact commands.
- Report anything runtime-related that was not exercised as **manually untested** — do not test it yourself and do not claim it works.
- If a failure can only be reproduced with a running server, stop at the static error and hand it over.

# Git — never change history without direct approval

- **No staging, no commits, no pushes.** Never run `git add`, `git stage`, `git commit`, `git push`, `git pull`, `git fetch`, `git tag`, `git stash`, `git merge`, `git rebase`, `git cherry-pick`, `git am` or `git revert` unless the owner asked for that exact command in that exact turn (`commit this`, `push it`). An instruction to change code is **not** permission to record it.
- **No history rewriting.** `git reset` (any mode), `git commit --amend`, `git push --force`, `git branch -D`, `git clean` and `git checkout -- <file>` destroy or move work; they need explicit approval every single time.
- **No silent recovery.** Do not run `git restore` / `git checkout` to undo a mistake on your own — say what broke, name the files, and ask first. The owner decides whether to restore, re-do, or keep the change.
- **Moving tracked files** (`git mv`) is a workspace edit the owner may or may not want staged — ask before renaming a tracked file, exactly like a commit.
- **Read-only git is always fine:** `git status`, `git diff`, `git log`, `git show`, `git ls-tree`, `git blame`, `git rev-parse`. Use these to understand the tree; never to change it.
- **Push is never automatic.** "Everything looks good" is not a signal to commit — finish the work, report what changed, and wait.

# Documentation

- Generic, reusable instructions live with the generic docs; project facts (paths, helper names, hosts, keys, commands) live in the project's own instructions file. Do not mix the two.
- Treat folders marked read-only as read-only. Editing or renaming a document needs the owner's explicit request, exactly like code.
