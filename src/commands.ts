import * as vscode from 'vscode';
import { GitService, BranchInfo, BackupInfo } from './services/gitService';
import { BranchTreeProvider } from './providers/branchTreeProvider';

export async function deleteBranch(git: GitService, branchInfo?: BranchInfo): Promise<void> {
  if (!branchInfo) return;

  const isSafe = branchInfo.isMerged;
  const label = isSafe ? 'Delete' : 'Force Delete (not merged — may lose commits)';

  const confirm = await vscode.window.showWarningMessage(
    `Delete branch "${branchInfo.name}"?` +
    (branchInfo.isMerged ? ' It is already merged.' : '\n\nWarning: this branch has not been merged.'),
    { modal: true },
    label
  );

  if (!confirm) return;

  try {
    await git.deleteBranch(branchInfo.name, !isSafe);
    vscode.window.showInformationMessage(`Deleted: ${branchInfo.name}`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    vscode.window.showErrorMessage(`Could not delete "${branchInfo.name}": ${msg}`);
  }
}

export async function deleteAllMerged(git: GitService, provider: BranchTreeProvider): Promise<void> {
  const merged = provider.getMergedBranches();

  if (merged.length === 0) {
    vscode.window.showInformationMessage('No merged branches to clean up.');
    return;
  }

  const preview = merged.map(b => `• ${b.name}  (${b.lastCommitRelative})`).join('\n');
  const confirm = await vscode.window.showWarningMessage(
    `Delete ${merged.length} merged branch(es)?\n\n${preview}`,
    { modal: true },
    `Delete ${merged.length} Branches`
  );

  if (!confirm) return;

  const failed: string[] = [];

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: 'Deleting merged branches…' },
    async progress => {
      for (let i = 0; i < merged.length; i++) {
        progress.report({
          increment: 100 / merged.length,
          message: merged[i].name
        });
        try {
          await git.deleteBranch(merged[i].name, false);
        } catch {
          failed.push(merged[i].name);
        }
      }
    }
  );

  const deleted = merged.length - failed.length;
  if (failed.length > 0) {
    vscode.window.showWarningMessage(
      `Deleted ${deleted} branch(es). Failed: ${failed.join(', ')}`
    );
  } else {
    vscode.window.showInformationMessage(`Deleted ${deleted} merged branch(es).`);
  }
}

export async function safeReset(git: GitService): Promise<void> {
  const hasChanges = await git.hasChanges();

  if (!hasChanges) {
    vscode.window.showInformationMessage('Working tree is already clean — nothing to reset.');
    return;
  }

  const { staged, modified, untracked } = await git.getStatus();
  const parts = [
    staged > 0 ? `${staged} staged` : null,
    modified > 0 ? `${modified} modified` : null,
    untracked > 0 ? `${untracked} untracked` : null
  ].filter(Boolean);

  const confirm = await vscode.window.showWarningMessage(
    `Safe Reset will stash your current changes (${parts.join(', ')}) as a backup, leaving the working tree clean.\n\nYou can restore from the "Safety Backups" panel at any time.`,
    { modal: true },
    'Backup & Reset'
  );

  if (confirm !== 'Backup & Reset') return;

  try {
    let ref = '';
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Creating safety backup…' },
      async () => {
        ref = await git.createBackup('before-reset');
      }
    );

    const action = await vscode.window.showInformationMessage(
      `Changes backed up to ${ref}. Working tree is now clean.`,
      'View Backups'
    );
    if (action === 'View Backups') {
      vscode.commands.executeCommand('gitHygiene.backups.focus');
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    vscode.window.showErrorMessage(`Safe Reset failed: ${msg}`);
  }
}

export async function safeClean(git: GitService): Promise<void> {
  const files = await git.previewClean();

  if (files.length === 0) {
    vscode.window.showInformationMessage('No untracked files to clean.');
    return;
  }

  const shown = files.slice(0, 10).map(f => `• ${f}`).join('\n');
  const extra = files.length > 10 ? `\n  …and ${files.length - 10} more` : '';

  const confirm = await vscode.window.showWarningMessage(
    `Safe Clean will delete ${files.length} untracked file(s):\n\n${shown}${extra}\n\nA stash backup is created first.`,
    { modal: true },
    'Backup & Clean'
  );

  if (confirm !== 'Backup & Clean') return;

  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Running Safe Clean…' },
      async progress => {
        progress.report({ message: 'Stashing untracked files…' });
        const ref = await git.createBackup('before-clean');
        progress.report({ message: 'Cleaning working tree…', increment: 50 });
        await git.performClean();
        vscode.window.showInformationMessage(
          `Cleaned ${files.length} file(s). Backup saved to ${ref}.`
        );
      }
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    vscode.window.showErrorMessage(`Safe Clean failed: ${msg}`);
  }
}

export async function restoreBackup(git: GitService): Promise<void> {
  const backups = await git.listBackups();

  if (backups.length === 0) {
    vscode.window.showInformationMessage('No Git Hygiene backups found.');
    return;
  }

  const items = backups.map(b => ({
    label: b.action,
    description: b.stashRef,
    detail: b.date ? `Backed up on ${new Date(b.date).toLocaleString()}` : '',
    backup: b
  }));

  const pick = await vscode.window.showQuickPick(items, {
    title: 'Restore a Git Hygiene Backup',
    placeHolder: 'Select a backup to restore to your working tree'
  });

  if (!pick) return;

  await applyRestore(git, pick.backup);
}

export async function restoreSpecificBackup(git: GitService, backup: BackupInfo): Promise<void> {
  const confirm = await vscode.window.showWarningMessage(
    `Restore backup "${backup.action}"?\n\nThis applies the stashed changes back to your working tree.`,
    { modal: true },
    'Restore'
  );

  if (confirm !== 'Restore') return;

  await applyRestore(git, backup);
}

async function applyRestore(git: GitService, backup: BackupInfo): Promise<void> {
  try {
    await git.restoreBackup(backup.stashRef);
    vscode.window.showInformationMessage(`Restored: ${backup.action}`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    vscode.window.showErrorMessage(`Restore failed: ${msg}`);
  }
}
