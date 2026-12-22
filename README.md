# Git Status for Stream Deck

One visible key per Git working tree. Press a key to review incoming commits, local changes and pending pushes in your browser. The plugin runs inside Stream Deck on macOS and requires Stream Deck 7.1 or later, Node 24 supplied by Stream Deck, and Git at /usr/bin/git.

## Install or update

Open the packaged GitStatus-0.3.0.streamDeckPlugin file with Stream Deck. Approve the update. The action ID and existing folder and label settings are unchanged. For a new key, drag **Git Status → Repository** onto a key. Enter an absolute working tree root or a path starting with `~/`. Use trusted repositories only. Stream Deck stores paths in profiles, so review them before sharing.

Automatic short names are on by default. A multiword folder like `sample-project` becomes **SP**. Single words use the first four uppercase characters. Turn off automatic shortening to use the folder name. A display name override always wins. Clear the override to restore the automatic label. Long names are abbreviated on the key.

## Read the key

- Green check mark means no local files changed and the checked-out branch matches its locally known upstream.
- Amber shows the changed file count. Staged and unstaged changes to the same file count once. Untracked files count individually.
- Blue shows the number of commits to push or behind. Red indicates conflicts or diverged history. Up and down arrows show ahead and behind counts together.
- NO TRACK means there is no usable upstream comparison. AUTH indicates an authentication failure. STALE means the optional fetch failed. SET and ERR indicate an empty or unavailable path.

Counts apply to the selected working tree and its checked-out branch. Other branches, stashes, ignored files and separate worktrees require separate checks. A clean key cannot establish that all work is backed up.

## Review

Press once to open the local page. Press again to update the connected tab. A background tab may stay in the background. Close the tab to open a new one on the next press. Switching profiles, changing settings or quitting Stream Deck disconnects the session.

The file list is a snapshot. Select a file to read its current diff. The two status characters describe the index and working tree; ?? means untracked. Diffs are limited to 1 MiB and 4,000 visible lines per section. The pending list shows up to 100 outgoing commit subjects. The page never stages, commits or pushes. Copy review prompt puts instructions and the repository and branch names on the clipboard. Review the text before sharing it with a tool.

Each key opens a loopback-only server on demand using a random port and a secret in the URL fragment. Keep review URLs private. No analytics, external assets or AI requests. Browser history and extensions may have access to local review pages. Files can contain sensitive data.

## Review and pull

1. Press the key. If automatic fetching is off, choose **Fetch now** to check upstream. Fetching alone leaves local files untouched.
2. Check the incoming authors, dates, subjects and combined file diffs. The preview compares the common ancestor against the exact upstream commit. A rename appears as a deletion and an addition.
3. Choose **Pull** only if you want to update the checked-out branch. A click authorizes a fast-forward to the displayed revision. The plugin checks again before and after a fresh fetch. It refuses to proceed on local changes (including untracked files), divergence, a changed revision, missing upstream, failed fetch or an in-progress Git operation. If something changed, review the new snapshot.

Only the browser action can update local files. It runs Git with hooks disabled, without auto-stashing or recursive submodule updates. Avoid concurrent branch switches while Git runs. The page and key refresh after the update. A review URL grants access to this operation, so do not share it.

## Remote status

Local status refreshes every 30 seconds while visible. By default the upstream comparison uses the last available tracking reference. Enable **Fetch upstream** per key for a non-interactive attempt on first display, every ten minutes while visible and on press. This contacts the configured remote and updates its tracking ref, without merging or pushing. Some credential helpers may require a separate manual fetch. A failed fetch leaves the cached counts visible with a warning.

## Development

Use Node 24 to run `node --test test.js smoke.test.js`. Tests use disposable repositories, including a local bare remote. The browser test uses an isolated Chrome profile and skips when Google Chrome is unavailable. Package from the project root using a fresh output filename.

```sh
zip -Xqr GitStatus-0.3.0.streamDeckPlugin com.marlonvibes.gitstatus.sdPlugin
```

For a hardware check, compare a clean tracked repository against a modified one. Press each key and inspect its diff or clean state. Change a short name and press again to verify settings persist and repeated presses refresh a single tab.
