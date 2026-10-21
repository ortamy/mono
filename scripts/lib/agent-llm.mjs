const SYSTEM_PROMPT = 'Ты SEO-редактор. Сохраняй tone of voice. Не выдумывай цифры. Сохраняй frontmatter-поля, меняй только updated и, если нужно, title/description/keywords. Возвращай ТОЛЬКО валидный JSON-объект без markdown-обёрток (без ```json) и без пояснений. Ответ должен начинаться с { и заканчиваться }.';

export async function analyze(post) {
  const provider = process.env.OPENAI_API_KEY ? 'openai' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : null;
  if (!provider) throw new Error('No LLM API key');

  const userPrompt = `Текущий MDX:\n\n---\n${post.body}\n---\n\nFrontmatter: ${JSON.stringify(post.frontmatter)}\n\nОбнови статью под 2026 год, добавь свежие ключевые слова. Верни JSON: {"newTitle": "...", "newDescription": "...", "newBody": "...", "newKeywords": [...], "reason": "..."}. Если изменений не нужно — верни {"reason": "no changes"}.`;

  let raw = '';
  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.3,
      }),
    });
    const json = await res.json();
    raw = json.choices?.[0]?.message?.content ?? '';
  } else {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const json = await res.json();
    raw = json.content?.[0]?.text ?? '';
  }

  try {
    return JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch {}
    }
    throw new Error(`Не удалось распарсить JSON от LLM. Начало ответа: ${raw.slice(0, 200)}`);
  }
}
