import * as vscode from 'vscode';
import { GitService, BackupInfo } from '../services/gitService';

class BackupItem extends vscode.TreeItem {
  constructor(public readonly backup: BackupInfo) {
    super(backup.action, vscode.TreeItemCollapsibleState.None);

    const dateStr = backup.date ? new Date(backup.date).toLocaleString() : '';
    this.description = dateStr;
    this.tooltip = new vscode.MarkdownString(
      `**${backup.action}**\n\nStash: \`${backup.stashRef}\`\n\nDate: ${dateStr}\n\n*Click to restore*`
    );
    this.iconPath = new vscode.ThemeIcon('archive');
    this.contextValue = 'backup';
    this.command = {
      command: 'gitHygiene.restoreSpecificBackup',
      title: 'Restore Backup',
      arguments: [backup]
    };
  }
}

class InfoItem extends vscode.TreeItem {
  constructor(message: string, icon = 'info') {
    super(message, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(icon);
  }
}

export class BackupTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private backups: BackupInfo[] = [];
  private loading = true;

  constructor(private readonly git: GitService) {}

  refresh(): void {
    this.loading = true;
    this._onDidChangeTreeData.fire();
    this.load();
  }

  private async load(): Promise<void> {
    this.backups = await this.git.listBackups();
    this.loading = false;
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(): vscode.TreeItem[] {
    if (this.loading) return [new InfoItem('Loading backups…', 'loading~spin')];
    if (this.backups.length === 0) {
      return [new InfoItem('No backups yet — use Safe Reset or Safe Clean to create one.', 'shield')];
    }
    return this.backups.map(b => new BackupItem(b));
  }
}
