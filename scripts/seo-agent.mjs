import { readAllPosts, writePost } from './lib/agent-fs.mjs';
import { classifyPost } from './lib/agent-analysis.mjs';
import { analyze } from './lib/agent-llm.mjs';
import { createPullRequest } from './lib/agent-github.mjs';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dryRun = !args.includes('--apply');
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;

async function main() {
  const hasOpenAI = !!process.env.OPENAI_API_KEY;
  const hasAnthropic = !!process.env.ANTHROPIC_API_KEY;
  if (!hasOpenAI && !hasAnthropic) {
    console.error('Нет API ключа: OPENAI_API_KEY или ANTHROPIC_API_KEY');
    process.exit(1);
  }

  let trends = [];
  let metrics = null;
  const trendsPath = path.join(process.cwd(), 'data/seo-agent/trends.json');
  const metricsPath = path.join(process.cwd(), 'data/seo-agent/gsc.json');
  if (fs.existsSync(trendsPath)) trends = JSON.parse(fs.readFileSync(trendsPath, 'utf8'));
  if (fs.existsSync(metricsPath)) metrics = JSON.parse(fs.readFileSync(metricsPath, 'utf8'));

  const posts = readAllPosts();
  const changes = [];
  let processed = 0;

  for (const post of posts) {
    if (processed >= limit) break;
    const { action, reason } = classifyPost(post, { trends, metrics });
    console.log(`[${post.slug}] ${action} — ${reason}`);

    if (action === 'SKIP') continue;

    if (action === 'ARCHIVE') {
      if (!dryRun) {
        const { archivePost } = await import('./lib/agent-fs.mjs');
        archivePost(post.slug);
      }
      changes.push({ slug: post.slug, action: 'ARCHIVE', reason, filePath: post.filePath });
      processed++;
      continue;
    }

    if (action === 'UPDATE') {
      const result = await analyze(post);
      if (result.reason === 'no changes' || result.reason === 'parse error') {
        console.log(`  → ${result.reason}`);
        continue;
      }
      const newFrontmatter = { ...post.frontmatter, updated: new Date().toISOString().slice(0, 10) };
      if (result.newTitle) newFrontmatter.title = result.newTitle;
      if (result.newDescription) newFrontmatter.description = result.newDescription;
      if (result.newKeywords) newFrontmatter.keywords = result.newKeywords;
      const newBody = result.newBody || post.body;

      if (!dryRun) {
        writePost(post.filePath, newFrontmatter, newBody);
      }
      changes.push({
        slug: post.slug,
        action: 'UPDATE',
        reason: result.reason || reason,
        filePath: post.filePath,
      });
      processed++;
    }
  }

  const report = {
    runAt: new Date().toISOString(),
    dryRun,
    changes,
  };

  const outDir = path.join(process.cwd(), 'data/seo-agent');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'last-run.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log('\nОтчёт:', JSON.stringify(report, null, 2));

  if (!dryRun && changes.length > 0) {
    const date = new Date().toISOString().slice(0, 10);
    const prUrl = await createPullRequest({
      branch: `bot/seo-update-${date}`,
      title: `chore(seo): agent update ${date}`,
      body: `Агент подготовил ${changes.length} изменений.\n\n${changes.map((c) => `- ${c.slug}: ${c.action} — ${c.reason}`).join('\n')}\n\nПроверь diff, нажми Merge если ок.`,
      changes,
    });
    if (prUrl) {
      console.log('PR:', prUrl);
      const tgToken = process.env.TELEGRAM_BOT_TOKEN;
      const tgChat = process.env.TELEGRAM_CHAT_ID;
      if (tgToken && tgChat) {
        const text = `Агент подготовил PR с ${changes.length} обновлениями. Проверь: ${prUrl}`;
        await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: tgChat, text, parse_mode: 'HTML' }),
        });
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
