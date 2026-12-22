# Working on Git Status

Read [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) before editing. Keep changes focused and compatible with existing Stream Deck profiles.

- Use Node 24 built-ins. Preserve the manifest UUID, action UUID and saved folder and label settings across updates.
- Test only with disposable repositories and local remotes. Use synthetic paths, names and email addresses in tests, docs and screenshots.
- Keep Git arguments separate from shell input. Restrict diff requests to the reviewed file list. Keep the listener on loopback and enforce session, origin and revision checks for writes.
- A key press may open a review and fetch when enabled. Only an explicit browser approval may fast-forward to the exact reviewed commit. Never introduce automatic staging, committing, pushing or stashing.
- Run `node --test test.js smoke.test.js` and `git diff --check`. Report skipped tests and hardware checks separately.
- Do not install an update, edit live profiles, publish a package or push code without explicit authorization.
