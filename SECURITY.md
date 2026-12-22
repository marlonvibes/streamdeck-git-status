# Security and privacy

## What the plugin can access

Use only trusted repositories. The plugin runs as your macOS user and invokes local Git. Git configuration, filters, SSH and credential helpers can affect its behavior. Profile settings contain repository paths and custom labels. Remove them before sharing a profile.

Local checks read working tree status. Review pages can display untracked content, private diffs, authors and commit subjects. The plugin does not send analytics or call AI services. Fetch and Pull contact the configured Git remote. Copying a prompt puts repository and branch names on the system clipboard.

## Local review sessions

The first review gesture starts one shared listener on a random loopback port inside the plugin process. All open reviews share a dashboard session. The review URL contains a secret in its fragment. Anyone with access to that URL on your Mac may be able to read changes or approve an update. Browser history and extensions may expose it. Exclude the address bar from screenshots.

Closing a repository tab revokes its review ID. Reconfiguring or hiding a key also removes its review. After the last browser disconnects, a 60-second grace period allows reopening the page. Once idle for that period, the listener stops and the session secret and tab snapshots are discarded. Quitting Stream Deck ends the session immediately.

The plugin checks the origin and session for browser actions. Pull rechecks the branch, working tree and exact revision before a fast-forward. Git hooks, automatic stashing and recursive submodule updates are disabled for that operation. A key explicitly configured for **Safe pull** can also approve an update on release, without a browser session. Its approval covers only the commit reported by that fetch. Both paths share a per-worktree pull lock and recheck the branch, HEAD, upstream and clean status before updating. Changing settings or hiding the key invalidates pending approval but cannot undo a Git update already started. Avoid concurrent Git operations because other processes can still change the checkout between checks and the update.

## Reporting an issue

Use GitHub’s private vulnerability reporting option in the repository’s Security tab if available. Otherwise ask the maintainer for a private channel without disclosing sensitive details in public. Include the affected version, impact and a minimal reproduction with fictional data. Never send live review URLs, credentials or private source.
