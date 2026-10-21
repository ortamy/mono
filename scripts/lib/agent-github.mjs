import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export async function createPullRequest({ branch, title, body, changes }) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('GITHUB_TOKEN отсутствует — PR не создаётся');
    return null;
  }

  const date = new Date().toISOString().slice(0, 10);
  const branchName = branch || `bot/seo-update-${date}`;

  try {
    execSync(`git checkout -b ${branchName}`, { stdio: 'inherit' });
    for (const c of changes) {
      execSync(`git add "${c.filePath}"`, { stdio: 'inherit' });
    }
    execSync(`git commit -m "chore(seo): agent update ${date}"`, { stdio: 'inherit' });
    execSync(`git push origin ${branchName}`, { stdio: 'inherit' });
    const prUrl = execSync(
      `gh pr create --title "${title}" --body "${body.replace(/"/g, '\\"')}" --base main --head ${branchName}`,
      { encoding: 'utf8' },
    ).trim();
    return prUrl;
  } catch (e) {
    console.error('PR creation failed:', e.message);
    return null;
  }
}
