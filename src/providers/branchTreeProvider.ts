import * as vscode from 'vscode';
import { GitService, BranchInfo } from '../services/gitService';

type BranchCategory = 'merged' | 'orphaned' | 'stale';

class CategoryItem extends vscode.TreeItem {
  constructor(
    public readonly category: BranchCategory,
    public readonly branches: BranchInfo[]
  ) {
    const labels: Record<BranchCategory, string> = {
      merged: 'Merged Branches',
      orphaned: 'Orphaned Branches',
      stale: 'Stale Branches'
    };
    const icons: Record<BranchCategory, string> = {
      merged: 'git-merge',
      orphaned: 'question',
      stale: 'history'
    };
    super(`${labels[category]} (${branches.length})`, vscode.TreeItemCollapsibleState.Expanded);
    this.iconPath = new vscode.ThemeIcon(icons[category]);
    this.contextValue = 'category';
  }
}

export class BranchItem extends vscode.TreeItem {
  constructor(public readonly branchInfo: BranchInfo) {
    super(branchInfo.name, vscode.TreeItemCollapsibleState.None);

    const tags: string[] = [];
    if (branchInfo.isMerged) tags.push('merged');
    if (branchInfo.isOrphaned) tags.push('remote gone');

    this.description = `${branchInfo.lastCommitRelative} · ${branchInfo.lastCommitMessage.slice(0, 50)}`;

    this.tooltip = new vscode.MarkdownString(
      `### ${branchInfo.name}\n\n` +
      `**Last commit:** ${branchInfo.lastCommitDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}\n\n` +
      `**Message:** ${branchInfo.lastCommitMessage}\n\n` +
      (tags.length ? `**Flags:** ${tags.join(', ')}\n\n` : '') +
      `**Days idle:** ${branchInfo.daysSinceCommit}`
    );

    this.contextValue = branchInfo.isMerged ? 'mergedBranch'
      : branchInfo.isOrphaned ? 'orphanedBranch'
      : 'staleBranch';

    const iconName = branchInfo.isMerged ? 'git-merge'
      : branchInfo.isOrphaned ? 'git-branch'
      : 'clock';
    const colorId = branchInfo.isMerged
      ? 'gitDecoration.deletedResourceForeground'
      : branchInfo.isOrphaned
      ? 'gitDecoration.ignoredResourceForeground'
      : 'gitDecoration.modifiedResourceForeground';

    this.iconPath = new vscode.ThemeIcon(iconName, new vscode.ThemeColor(colorId));
  }
}

class InfoItem extends vscode.TreeItem {
  constructor(message: string, icon = 'info') {
    super(message, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(icon);
  }
}

export class BranchTreeProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<vscode.TreeItem | undefined | null>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private branches: BranchInfo[] = [];
  private state: 'loading' | 'error' | 'ready' = 'loading';
  private errorMsg = '';

  constructor(private readonly git: GitService) {}

  refresh(): void {
    this.state = 'loading';
    this._onDidChangeTreeData.fire(null);
    this.load();
  }

  private async load(): Promise<void> {
    try {
      this.branches = await this.git.analyzeBranches();
      this.state = 'ready';
    } catch (e: unknown) {
      this.errorMsg = e instanceof Error ? e.message : String(e);
      this.state = 'error';
    }
    this._onDidChangeTreeData.fire(null);
  }

  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: vscode.TreeItem): vscode.TreeItem[] {
    if (this.state === 'loading') return [new InfoItem('Analyzing branches…', 'loading~spin')];
    if (this.state === 'error') return [new InfoItem(`Error: ${this.errorMsg}`, 'error')];

    if (!element) return this.getRootItems();

    if (element instanceof CategoryItem) {
      return element.branches.map(b => new BranchItem(b));
    }

    return [];
  }

  private getRootItems(): vscode.TreeItem[] {
    const config = vscode.workspace.getConfiguration('gitHygiene');
    const staleDays = config.get<number>('staleDaysThreshold', 30);

    const merged = this.branches.filter(b => b.isMerged);
    const orphaned = this.branches.filter(b => !b.isMerged && b.isOrphaned);
    const stale = this.branches.filter(b => !b.isMerged && !b.isOrphaned && b.daysSinceCommit >= staleDays);

    if (merged.length === 0 && orphaned.length === 0 && stale.length === 0) {
      return [new InfoItem('All branches look healthy!', 'check')];
    }

    const items: vscode.TreeItem[] = [];
    if (merged.length > 0) items.push(new CategoryItem('merged', merged));
    if (orphaned.length > 0) items.push(new CategoryItem('orphaned', orphaned));
    if (stale.length > 0) items.push(new CategoryItem('stale', stale));
    return items;
  }

  getMergedBranches(): BranchInfo[] {
    return this.branches.filter(b => b.isMerged);
  }
}
