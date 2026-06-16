import * as vscode from 'vscode';
import { GitService } from './services/gitService';
import { BranchTreeProvider } from './providers/branchTreeProvider';
import { BackupTreeProvider } from './providers/backupTreeProvider';
import {
  deleteBranch,
  deleteAllMerged,
  safeReset,
  safeClean,
  restoreBackup,
  restoreSpecificBackup
} from './commands';
import { BackupInfo, BranchInfo } from './services/gitService';

export function activate(context: vscode.ExtensionContext): void {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders) return;

  const git = new GitService(folders[0].uri.fsPath);
  const branchProvider = new BranchTreeProvider(git);
  const backupProvider = new BackupTreeProvider(git);

  const branchView = vscode.window.createTreeView('gitHygiene.branches', {
    treeDataProvider: branchProvider,
    showCollapseAll: true
  });

  const backupView = vscode.window.createTreeView('gitHygiene.backups', {
    treeDataProvider: backupProvider,
    showCollapseAll: false
  });

  const refreshAll = (): void => {
    branchProvider.refresh();
    backupProvider.refresh();
  };

  context.subscriptions.push(
    branchView,
    backupView,

    vscode.window.onDidChangeWindowState(state => {
      const cfg = vscode.workspace.getConfiguration('gitHygiene');
      if (state.focused && cfg.get<boolean>('autoRefreshOnFocus', true)) {
        refreshAll();
      }
    }),

    vscode.commands.registerCommand('gitHygiene.refresh', refreshAll),
    vscode.commands.registerCommand('gitHygiene.refreshBackups', () => backupProvider.refresh()),

    vscode.commands.registerCommand('gitHygiene.deleteBranch', async (item: { branchInfo?: BranchInfo }) => {
      await deleteBranch(git, item?.branchInfo);
      branchProvider.refresh();
    }),

    vscode.commands.registerCommand('gitHygiene.deleteAllMerged', async () => {
      await deleteAllMerged(git, branchProvider);
      branchProvider.refresh();
    }),

    vscode.commands.registerCommand('gitHygiene.safeReset', async () => {
      await safeReset(git);
      refreshAll();
    }),

    vscode.commands.registerCommand('gitHygiene.safeClean', async () => {
      await safeClean(git);
      refreshAll();
    }),

    vscode.commands.registerCommand('gitHygiene.restoreBackup', async () => {
      await restoreBackup(git);
      refreshAll();
    }),

    vscode.commands.registerCommand('gitHygiene.restoreSpecificBackup', async (backup: BackupInfo) => {
      await restoreSpecificBackup(git, backup);
      refreshAll();
    })
  );

  refreshAll();
}

export function deactivate(): void {}
