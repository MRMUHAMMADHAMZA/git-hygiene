import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface BranchInfo {
  name: string;
  lastCommitDate: Date;
  lastCommitRelative: string;
  lastCommitMessage: string;
  isMerged: boolean;
  isOrphaned: boolean;
  daysSinceCommit: number;
}

export interface BackupInfo {
  stashRef: string;
  action: string;
  date: string;
}

export class GitService {
  constructor(private readonly repoPath: string) {}

  async run(...args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd: this.repoPath,
      maxBuffer: 10 * 1024 * 1024
    });
    return stdout.trim();
  }

  async getCurrentBranch(): Promise<string> {
    return this.run('rev-parse', '--abbrev-ref', 'HEAD');
  }

  async getDefaultBranch(): Promise<string> {
    try {
      const ref = await this.run('symbolic-ref', 'refs/remotes/origin/HEAD');
      return ref.replace('refs/remotes/origin/', '');
    } catch {
      try {
        await this.run('rev-parse', '--verify', 'main');
        return 'main';
      } catch {
        return 'master';
      }
    }
  }

  async analyzeBranches(): Promise<BranchInfo[]> {
    const [currentBranch, defaultBranch] = await Promise.all([
      this.getCurrentBranch(),
      this.getDefaultBranch()
    ]);

    const allOutput = await this.run('branch', '--format=%(refname:short)');
    const allBranches = allOutput
      .split('\n')
      .map(b => b.trim())
      .filter(b => b && b !== currentBranch && b !== defaultBranch);

    if (allBranches.length === 0) return [];

    const mergedSet = new Set<string>();
    const orphanedSet = new Set<string>();

    await Promise.all([
      (async () => {
        try {
          const out = await this.run('branch', '--merged', defaultBranch, '--format=%(refname:short)');
          out.split('\n').filter(Boolean).forEach(b => mergedSet.add(b.trim()));
        } catch {}
      })(),
      (async () => {
        try {
          const out = await this.run('branch', '-vv');
          for (const line of out.split('\n')) {
            if (line.includes(': gone]')) {
              const name = line.trim().replace(/^\*\s*/, '').split(/\s+/)[0];
              orphanedSet.add(name);
            }
          }
        } catch {}
      })()
    ]);

    const now = Date.now();
    const results: BranchInfo[] = [];

    await Promise.all(
      allBranches.map(async branch => {
        try {
          const log = await this.run('log', '-1', '--format=%ci|%cr|%s', branch);
          const pipeIdx = log.indexOf('|');
          const pipe2Idx = log.indexOf('|', pipeIdx + 1);
          const dateStr = log.slice(0, pipeIdx);
          const relative = log.slice(pipeIdx + 1, pipe2Idx);
          const message = log.slice(pipe2Idx + 1);

          const date = new Date(dateStr);
          const daysSince = Math.floor((now - date.getTime()) / 86_400_000);

          results.push({
            name: branch,
            lastCommitDate: date,
            lastCommitRelative: relative || `${daysSince}d ago`,
            lastCommitMessage: message.trim(),
            isMerged: mergedSet.has(branch),
            isOrphaned: orphanedSet.has(branch),
            daysSinceCommit: daysSince
          });
        } catch {}
      })
    );

    return results.sort((a, b) => b.daysSinceCommit - a.daysSinceCommit);
  }

  async deleteBranch(name: string, force = false): Promise<void> {
    await this.run('branch', force ? '-D' : '-d', name);
  }

  async createBackup(label: string): Promise<string> {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const message = `git-hygiene-backup: ${label} @ ${ts}`;
    try {
      await this.run('stash', 'push', '--include-untracked', '-m', message);
    } catch {
      // Nothing to stash — working tree is clean
    }
    return await this.run('stash', 'list', '--format=%gd', '-1');
  }

  async listBackups(): Promise<BackupInfo[]> {
    let output = '';
    try {
      output = await this.run('stash', 'list', '--format=%gd|%s|%ci');
    } catch {
      return [];
    }

    return output
      .split('\n')
      .filter(line => line.includes('git-hygiene-backup'))
      .map(line => {
        const firstPipe = line.indexOf('|');
        const secondPipe = line.indexOf('|', firstPipe + 1);
        const stashRef = line.slice(0, firstPipe);
        const rawMsg = line.slice(firstPipe + 1, secondPipe);
        const date = line.slice(secondPipe + 1);
        const match = rawMsg.match(/git-hygiene-backup:\s*(.+)/);
        return { stashRef, action: match ? match[1] : rawMsg, date };
      });
  }

  async restoreBackup(stashRef: string): Promise<void> {
    await this.run('stash', 'pop', stashRef);
  }

  async getStatus(): Promise<{ staged: number; modified: number; untracked: number; total: number }> {
    const output = await this.run('status', '--porcelain');
    const lines = output.split('\n').filter(Boolean);
    let staged = 0, modified = 0, untracked = 0;
    for (const line of lines) {
      if (line.startsWith('??')) untracked++;
      else if (line[0] !== ' ') staged++;
      if (line[1] !== ' ' && line[1] !== '?') modified++;
    }
    return { staged, modified, untracked, total: lines.length };
  }

  async hasChanges(): Promise<boolean> {
    const status = await this.getStatus();
    return status.total > 0;
  }

  async previewClean(): Promise<string[]> {
    try {
      const output = await this.run('clean', '-nfd');
      return output.split('\n').filter(Boolean).map(l => l.replace(/^Would remove /, ''));
    } catch {
      return [];
    }
  }

  async performClean(): Promise<void> {
    await this.run('clean', '-fd');
  }
}
