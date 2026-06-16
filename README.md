# Git Hygiene

Clean up stale branches and protect against dangerous Git operations — right inside VS Code.

## Features

### Branch Health Panel

Git Hygiene adds a dedicated panel to the Activity Bar that scans your local branches and groups them by health:

- **Merged** — branches already merged into your default branch (`main`/`master`), safe to delete
- **Orphaned** — branches whose remote tracking branch is gone (deleted on the server)
- **Stale** — branches with no commit activity beyond the configured threshold (default: 30 days)

Each branch shows its last commit message and how long ago it was made, so you can decide at a glance what to keep.

### One-Click Branch Cleanup

- **Delete Branch** — right-click any branch in the panel. Merged branches delete cleanly; unmerged branches show a warning before force-deleting.
- **Delete All Merged** — bulk-delete every merged branch at once with a preview of what will be removed.

### Safe Reset (with automatic backup)

Instead of running `git reset --hard` and losing your work, Safe Reset stashes your staged, modified, and untracked files as a named backup first, then leaves your working tree clean. You can restore the backup at any time from the Safety Backups panel.

### Safe Clean (with automatic backup)

Previews all untracked files that would be removed, stashes them as a backup, then runs `git clean`. Nothing is permanently lost.

### Safety Backups Panel

All backups created by Safe Reset and Safe Clean appear in the Safety Backups panel. Click any entry to restore it back to your working tree.

## Commands

| Command | Description |
|---|---|
| `Git Hygiene: Safe Reset (with backup)` | Backup & reset the working tree |
| `Git Hygiene: Safe Clean (with backup)` | Backup & remove untracked files |
| `Git Hygiene: Restore a Backup` | Pick a backup to restore via quick pick |
| `Git Hygiene: Delete All Merged Branches` | Bulk-delete all merged branches |
| `Git Hygiene: Refresh` | Manually refresh the branch list |

## Settings

| Setting | Default | Description |
|---|---|---|
| `gitHygiene.staleDaysThreshold` | `30` | Days without a commit before a branch is considered stale |
| `gitHygiene.autoRefreshOnFocus` | `true` | Refresh automatically when the VS Code window gains focus |

## Requirements

- Git must be installed and available on your `PATH`
- Open a workspace that contains a `.git` folder

## Extension Settings

Open VS Code Settings (`Ctrl+,`) and search for **Git Hygiene** to configure the extension.
