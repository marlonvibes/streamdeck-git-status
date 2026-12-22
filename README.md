# Git Status for Stream Deck

Before you close your laptop, glance at your Stream Deck. Which repo has uncommitted files? Did you push the docs? Is there anything new to pull?

Give each working tree a key. Press it to see the files, diffs and commits behind the count.

![Six example keys showing a clean branch, three changed files, two commits to push, one incoming commit, diverged history and a missing upstream](docs/images/keys.png)

## Set up your first key

You need macOS 13 or later, Stream Deck 7.1 or later with its Node 24 runtime, and a working Git installation. The plugin has no npm dependencies.

1. Open a trusted `.streamDeckPlugin` package and approve installation in Stream Deck. If you have the source, [build the package](#build-the-package) first.
2. Drag **Git Status → Repository** to an empty key.
3. Enter the root of a trusted Git checkout, for example `~/Developer/lunar-cafe`. Use a separate key for each worktree.
4. The example folder becomes **LC**. Set **Display name override** to choose your own label. Clear it to go back to automatic naming.
5. Press the key. Your default browser opens a local review. Select **Fetch now** to check the remote without changing local files.

## Read the key

| Key | What it means |
| --- | --- |
| Green ✓ | The working tree is clean and the current branch matches its last known upstream. |
| Amber FILES | Changed files, including untracked files. A file with both staged and unstaged edits counts once. |
| Blue TO PUSH or BEHIND | Commits waiting to go out or come in. |
| Red ! or CONFLICT | History diverged or Git has unresolved conflicts. ↑ means ahead and ↓ means behind. |
| NO TRACK or DETACHED | Git has no usable upstream comparison for this checkout. |
| AUTH or STALE | Fetch failed. The review explains what to check. |
| SET or ERR | Choose a folder or verify its path and Git access. |

**A green check uses the last available comparison.** The key checks local status every 30 seconds while visible. For fresher remote counts, turn on **Fetch upstream** to fetch when the key appears, every ten minutes while visible and on press. Other branches, stashes, ignored files and other worktrees are outside this check.

## One dashboard for all your keys

Press the first key to open the dashboard in your default browser. Each additional key opens a repository tab inside that page. Press a key again to select its tab and refresh the review. The browser may stay in the background.

- Click a tab or focus the tab strip and use the arrow keys to switch. Each tab remembers its selected file and scroll position.
- The colored dots track the physical keys. The review below is a snapshot, so press the key to update the file list.
- Click **×** or press Delete on a focused tab to close that review. Press its key to bring it back.
- After the last browser disconnects, the plugin shuts down its shared listener and clears the reviews after 60 seconds. Local key monitoring continues. The next press starts the dashboard again.

## Review before you pull

Here the fictional Lunar Cafe project is one commit behind. Selecting a file shows exactly what the incoming commit changes.

![Local review of a fictional menu update, with the incoming commit, two files, a line-by-line diff and a Pull 1 commit button](docs/images/review.png)

- **Local files** shows staged and working tree changes separately. `??` means untracked. Select a file to read its current diff.
- **Incoming** shows authors, dates and the combined diff from the common ancestor. Renames appear as deletions and additions. **Pending push** lists up to 100 outgoing commit subjects.
- **Pull** updates the checked-out branch only when Git can fast-forward cleanly to the reviewed revision. The plugin checks again before and after fetching. If the branch or remote changed, review the new snapshot. Avoid switching branches while the update runs.
- **Copy review prompt** copies instructions and the repository and branch names. You decide whether to share them. No AI account is needed.

The plugin never stages, commits or pushes. Preview limits are 1 MiB per diff and 4,000 displayed lines per section. Use Git directly for larger changes.

## Privacy and troubleshooting

Each review runs locally. **Keep the review URL private.** It contains a session secret and can authorize a pull. The link covers all open reviews in the dashboard. Quit Stream Deck to end the session immediately. See [security and data handling](SECURITY.md).

The plugin uses Git's configured credential helpers, including SSH agent support for SSH remotes. GitHub CLI is optional. On macOS, the plugin searches system directories, both Homebrew prefixes and absolute directories inherited from Stream Deck. Restart Stream Deck after changing executable locations. **GIT MISSING** means no Git executable was found.

If fetching works in Terminal but the key says **AUTH**, check whether Git can use your credential helper without a prompt. Stream Deck runs outside your login shell. Use a helper available to Git in that environment. Never paste credentials into the folder or label fields.

## Build the package

From the repository root, create a fresh archive of the tracked plugin files. This packages the committed version and excludes tests, screenshots and local settings.

```sh
git archive --format=zip --output=GitStatus.streamDeckPlugin HEAD com.marlonvibes.gitstatus.sdPlugin
unzip -t GitStatus.streamDeckPlugin
open GitStatus.streamDeckPlugin
```

[Contributing and testing](CONTRIBUTING.md) · [Agent guide](AGENTS.md)
