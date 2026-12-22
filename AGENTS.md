# Working on Git Status

Read [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) before editing. Keep changes focused and compatible with existing Stream Deck profiles.

- Use Node 24 built-ins. Preserve the manifest UUID, action UUID and saved folder and label settings across updates.
- Test only with disposable repositories and local remotes. Use synthetic paths, names and email addresses in tests, docs and screenshots.
- Keep Git arguments separate from shell input. Restrict diff requests to the reviewed file list. Keep the listener on loopback and enforce session, origin and revision checks for writes.
- Default both gestures to review. Only explicit browser approval of the reviewed commit or a deliberately configured Safe pull gesture approving the freshly fetched commit may fast-forward. Never pull on a timer or on appearance. Never introduce automatic staging, committing, pushing or stashing.
- Run `node --test test.js smoke.test.js` and `git diff --check`. Report skipped tests and hardware checks separately.
- Do not install an update, edit live profiles, publish a package or push code without explicit authorization.
