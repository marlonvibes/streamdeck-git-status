# Git Status for Stream Deck

A local macOS prototype. Each visible Repository key checks one trusted Git working tree every 30 seconds. Press to refresh immediately. Requires Stream Deck 7.1+ with Node 24 and Git at /usr/bin/git.

## Try it

Open the local GitStatus.streamDeckPlugin package with Stream Deck. In a profile, drag **Git Status → Repository** onto a key. Enter the absolute path or ~/ path to a repository root and optionally a short label. Use a separate key for each linked worktree. Only configure repositories you trust. Stream Deck stores paths in profile settings, so check before sharing a profile.

The middle line counts staged, unstaged and untracked files together, counting a path only once. The bottom line compares HEAD with the locally known upstream. ↑ means ahead and ↓ means behind. In sync only describes commits. The plugin never fetches, stages, commits or pushes. Missing paths, Git failures, timeouts and oversized output display Unavailable. Changes to other worktrees and stashes are outside the count.

## Local checks

With Node 24 run `node --test test.js`. To package a fresh copy from the project root, run `zip -X -r GitStatus.streamDeckPlugin com.marlonvibes.gitstatus.sdPlugin`. No npm packages needed.

For a hardware check, use a temporary Git repository. Confirm Clean, add an untracked file, press the key, check for 1 file, then stage it and check the count stays at one. Switch profiles and return to check the settings persisted.
