# Contributing to Git Status

Start with a small reproducible example. Include the macOS and Stream Deck versions, expected key state and actual result. Replace private branch names, paths, authors and file contents with fictional values. Report sensitive problems privately as described in [SECURITY.md](SECURITY.md).

## Run locally

Use macOS, Git at `/usr/bin/git` and Node 24. No package install is required. From the repository root run

```sh
node --test test.js smoke.test.js
```

Set `SKIP_BROWSER=1` to skip all Chrome launches when testing without a browser. The tests use disposable working trees and local bare remotes. The browser checks run in an isolated Chrome profile and skip if Chrome is unavailable. Before submitting browser changes, run them with Google Chrome installed and confirm they passed.

Windows search paths have fixture tests only. Keep the manifest macOS-only until Git for Windows, credentials, key events, diffs and reviewed pulls have been tested on a Windows machine.

For a hardware trial, [build a package](README.md#build-the-package) and install it yourself. A package with the same plugin ID updates your existing installation. Use a disposable checkout, configure a key, change one untracked file and verify the count. Press two keys and verify they share a browser page. Press the first key again and check that its tab is selected and refreshed. Compare an incoming diff with Git before testing Pull.

## Where to make changes

The plugin lives in `com.marlonvibes.gitstatus.sdPlugin/`.

| File | Responsibility |
| --- | --- |
| `manifest.json`, `settings.html` | Action identity and per-key settings |
| `plugin.js` | Stream Deck events, timers and key rendering |
| `runtime.js` | Git discovery and the restricted child environment |
| `status.js` | Git subprocesses, status parsing and fetch |
| `incoming.js` | Pinned previews and fast-forward checks |
| `review.js`, `review/` | Local HTTP sessions and browser interface |

To regenerate the README images, run `node docs/screenshots.js` with Chrome installed. It renders example keys and a real review against a temporary fictional repository. Inspect both images before committing.

## Before opening a pull request

- Explain the user-visible change and tests run. Call out any skipped checks.
- Test failure cases alongside the happy path. For pull changes cover stale approvals, dirty files, divergence and duplicate clicks.
- Keep generated installers, profiles, credentials and real repository details out of Git.
- Keep action IDs and existing settings compatible. Describe any migration.
