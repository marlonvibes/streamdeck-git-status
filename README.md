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

## Choose what each press does

Both **Short press** and **Long press** default to **Open shared review**, including on existing keys. To review on tap and update on hold, set **Long press** to **Safe pull**. Release after at least 700 ms to use the long action. Use a standalone key. Multi Action events are ignored. Hiding or reconfiguring the key during a hold cancels it. Holds over 15 seconds are ignored.

- **Safe pull** approves the freshly fetched upstream commit without a browser prompt. It needs Git with `fetch --porcelain` support. It works with automatic fetch off. Only a clean branch strictly behind its upstream can advance. Untracked files, an operation in progress or diverged history block the update.
- **Refresh** checks local status. **Fetch** contacts the upstream and refreshes the count without updating local files. **None** ignores that gesture.

The key briefly shows **PULLED**, **UP TO DATE**, **SKIPPED** for a blocked update or **FAILED** for a failed fetch, verification or Git operation. Open the review to inspect the checkout. Busy keys can reject a pull with an alert. Wait for the operation to finish before pressing again.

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

**A green check uses the last available comparison.** The key checks local status every 30 seconds while visible. For fresher remote counts, turn on **Fetch upstream** to fetch when the key appears, every ten minutes while visible and when opening a review. Other branches, stashes, ignored files and other worktrees are outside this check.

## One dashboard for all your keys

Press the first key to open the dashboard in your default browser. Each additional key opens a repository tab inside that page. Press a key again to select its tab and refresh the review. The window request precedes the remote fetch. A connected dashboard receives a focus request instead of a duplicate window. If the browser blocks it, switch to the existing Git review tab.

- Click a tab or focus the tab strip and use the arrow keys to switch. Each tab remembers its selected file and scroll position.
- The colored dots track the physical keys. The review below is a snapshot, so press the key to update the file list.
- Click **×** or press Delete on a focused tab to close that review. Press its key to bring it back.
- After the last browser disconnects, the plugin shuts down its shared listener and clears the reviews after 60 seconds. Local key monitoring continues. The next press starts the dashboard again.

## Review before you pull

Here the fictional Lunar Cafe project is one commit behind. Selecting a file shows exactly what the incoming commit changes.

![Local review of a fictional menu update, with the incoming commit, two files, a line-by-line diff and a Pull 1 commit button](docs/images/review.png)

- **Local files** shows staged and working tree changes separately. `??` means untracked. Select a file to read its current diff.
- **Pending push** opens the first changed file on a clean branch that is ahead. **All changes** compares the common ancestor with the local commit, excluding incoming and uncommitted changes. Select any of the latest 100 outgoing commits to inspect its own diff, including changes later reverted. Merge commits are compared with their first parent.
- **Incoming** shows authors, dates and the combined diff from the common ancestor. Renames appear as deletions and additions.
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
package="GitStatus-$(git rev-parse --short HEAD).streamDeckPlugin"
git archive --format=zip --output="$package" HEAD com.marlonvibes.gitstatus.sdPlugin
unzip -t "$package"
```

The archive contains the complete plugin. No generated assets or previous installer are required. Open the verified archive in Stream Deck only when you want to install it.

[Contributing and testing](CONTRIBUTING.md) · [Agent guide](AGENTS.md)
