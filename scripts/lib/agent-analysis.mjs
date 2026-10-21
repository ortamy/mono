export function classifyPost(post, opts = {}) {
  const { trends = [], metrics } = opts;
  const now = Date.now();
  const published = new Date(post.frontmatter.updated ?? post.frontmatter.date).getTime();
  const ageDays = (now - published) / (1000 * 60 * 60 * 24);

  if (ageDays < 60) {
    return { action: 'SKIP', reason: `Возраст ${Math.round(ageDays)} дн. < 60 — песочница` };
  }

  const keywords = post.frontmatter.keywords || [];
  const intersects = keywords.some((k) => trends.includes(k));

  if (ageDays > 365 && !intersects && trends.length > 0) {
    return { action: 'ARCHIVE', reason: `Возраст ${Math.round(ageDays)} дн. > 365, ключи не пересекаются с трендами` };
  }

  if (metrics && metrics[post.slug]) {
    const m = metrics[post.slug];
    if (m.position && m.position > 20) {
      return { action: 'UPDATE', reason: `Позиция ${m.position} > 20 — нужен апдейт` };
    }
    if (m.ctr && m.ctr < 0.02) {
      return { action: 'UPDATE', reason: `CTR ${(m.ctr * 100).toFixed(1)}% < 2% — нужен апдейт` };
    }
  }

  if (ageDays > 180) {
    return { action: 'UPDATE', reason: `Возраст ${Math.round(ageDays)} дн. > 180 — обновить дату и ключи` };
  }

  return { action: 'SKIP', reason: `Возраст ${Math.round(ageDays)} дн. — актуальна` };
}
