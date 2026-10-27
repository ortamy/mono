'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Loader2, PenLine, Plus, Save, Search, Sparkles, Target, Trash2 } from 'lucide-react';

import {
  fetchAdminBlogPosts,
  generateAdminBlogPost,
  saveAdminBlogPost,
  suggestAdminBlogTopics,
} from '@/lib/admin/client';
import type { AdminBlogPost, BlogLang, BlogNiche, BlogStatus, BlogTopicIdea } from '@/lib/blog-types';

/**
 * Блог: список статей и редактор.
 *
 * Тексты живут в Supabase (`blog_posts`), а не в файлах: Render стирает диск
 * при рестарте, поэтому запись в content/blog на сервере была бы потерей
 * статьи при первом же деплое. Сохранение идёт в POST /api/admin/blog, после
 * чего роут вызывает revalidatePath — статья на сайте обновляется сразу.
 *
 * AI-генератор только заполняет форму: он ничего не публикует. Сначала
 * черновик читает человек, потом жмёт «Сохранить» — иначе в блог утекал бы
 * непроверенный текст.
 */

const EMPTY: AdminBlogPost = {
  slug: '',
  title: '',
  seo_title: '',
  seo_description: '',
  content: '',
  cover: '',
  status: 'draft',
  lang: 'ru',
  keywords: [],
  created_at: '',
  updated_at: '',
};

/** Подписи языков: в форме и в бейджах списка. */
const LANG_LABEL: Record<BlogLang, string> = { ru: 'RU', en: 'EN' };

function formatDate(value: string): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

/** Черновик в поля формы: ключевые слова приходят массивом, в форме — строка. */
function draftToPost(draft: {
  slug: string;
  title: string;
  seo_title: string;
  seo_description: string;
  content: string;
  keywords: string[];
  lang: BlogLang;
}): AdminBlogPost {
  return { ...EMPTY, ...draft, status: 'draft' };
}

function slugifyClient(title: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya',
  };
  return title
    .toLowerCase()
    .split('')
    .map((char) => map[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export default function BlogPanel({ active }: { active: boolean }) {
  const [posts, setPosts] = useState<AdminBlogPost[]>([]);
  const [selected, setSelected] = useState<AdminBlogPost>(EMPTY);
  const [originalSlug, setOriginalSlug] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  /** Slug статьи, у которой раскрыт список замечаний критика. */
  const [openIssues, setOpenIssues] = useState<string | null>(null);

  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState('');

  // SEO-стратег: ниша и язык независимы от языка открытого черновика — можно
  // посмотреть английские темы, не переключая редактор. Но «Написать черновик»
  // синхронизирует язык статьи с выбранным здесь, иначе EN-тема дала бы RU-текст.
  const [niche, setNiche] = useState<BlogNiche>('dental');
  const [seoLang, setSeoLang] = useState<BlogLang>('ru');
  const [topics, setTopics] = useState<BlogTopicIdea[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topicsError, setTopicsError] = useState('');
  const [draftingTopic, setDraftingTopic] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await fetchAdminBlogPosts();
    if (result.ok) {
      setPosts(result.posts);
      setLoaded(true);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;
    void fetchAdminBlogPosts().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setPosts(result.posts);
        setLoaded(true);
      } else {
        setError(result.error);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [active, loaded]);

  const dirty = useMemo(() => {
    if (!selected.title && !selected.content) return false;
    const existing = posts.find((post) => post.slug === originalSlug);
    if (!existing) return Boolean(selected.title || selected.content);
    return (
      existing.title !== selected.title ||
      existing.seo_title !== selected.seo_title ||
      existing.seo_description !== selected.seo_description ||
      existing.content !== selected.content ||
      existing.status !== selected.status ||
      existing.lang !== selected.lang ||
      existing.keywords.join(',') !== selected.keywords.join(',')
    );
  }, [selected, posts, originalSlug]);

  const pick = (post: AdminBlogPost) => {
    setSelected(post);
    setOriginalSlug(post.slug);
    setNotice('');
    setError('');
  };

  const startNew = () => {
    setSelected(EMPTY);
    setOriginalSlug('');
    setNotice('');
    setError('');
  };

  const patch = <K extends keyof AdminBlogPost>(key: K, value: AdminBlogPost[K]) => {
    setSelected((prev) => ({ ...prev, [key]: value }));
  };

  /**
   * Генерация статьи. `overrides` нужен кнопке «Написать черновик»: тема и язык
   * из карточки ещё не успели попасть в state формы, а генерировать нужно уже
   * сейчас — иначе модель получила бы старую тему.
   */
  const onGenerate = async (overrides?: {
    topic?: string;
    lang?: BlogLang;
    keyword?: string;
    keywords?: string[];
  }) => {
    const topicValue = (overrides?.topic ?? topic).trim();
    if (topicValue.length < 3) {
      setError('Опишите тему статьи — хотя бы три символа');
      return;
    }
    const lang = overrides?.lang ?? selected.lang;
    const keywords = (overrides?.keywords ?? selected.keywords).filter(Boolean);
    setGenerating(true);
    setError('');
    setNotice('');
    const result = await generateAdminBlogPost({
      topic: topicValue,
      audience: audience.trim() || undefined,
      // Главный запрос из SEO-стратега: по нему модель строит H1, H2 и первый абзац.
      keyword: overrides?.keyword,
      keywords: keywords.length > 0 ? keywords : undefined,
      // Язык берём из формы: админ выбирает EN и получает текст на английском,
      // а не перевод русского черновика.
      lang,
    });
    if (result.ok) {
      const draft = result.draft;
      setSelected(draftToPost(draft));
      setOriginalSlug('');
      setNotice(
        draft.lang === 'en'
          ? 'Черновик на английском готов. Проверьте текст и нажмите «Сохранить» — статья уйдёт в /en/blog.'
          : 'Черновик готов. Прочитайте текст и нажмите «Сохранить» — в блог он попадёт только после вашей проверки.',
      );
    } else {
      setError(result.error);
    }
    setGenerating(false);
  };

  const onSuggestTopics = async () => {
    setTopicsLoading(true);
    setTopicsError('');
    const result = await suggestAdminBlogTopics({ niche, lang: seoLang });
    if (result.ok) {
      setTopics(result.topics);
    } else {
      setTopics([]);
      setTopicsError(result.error);
    }
    setTopicsLoading(false);
  };

  /** Карточка SEO-темы → форма генератора + немедленный запуск генерации. */
  const writeDraftFromTopic = async (idea: BlogTopicIdea) => {
    setTopic(idea.title);
    // Ключевой запрос сразу виден в форме: после генерации админ сможет
    // проверить, что он попал в H1/H2, не заглядывая в ответ модели.
    setSelected((prev) => ({ ...prev, lang: seoLang, keywords: [idea.keyword] }));
    setDraftingTopic(idea.title);
    await onGenerate({ topic: idea.title, lang: seoLang, keyword: idea.keyword, keywords: [idea.keyword] });
    setDraftingTopic('');
  };

  const onSave = async () => {
    const slug = (selected.slug || slugifyClient(selected.title)).trim();
    if (!slug) {
      setError('Не удалось получить slug: заполните заголовок латиницей или укажите slug вручную');
      return;
    }
    if (!selected.title.trim()) {
      setError('Заголовок обязателен');
      return;
    }
    if (!selected.content.trim()) {
      setError('Текст статьи обязателен');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    const result = await saveAdminBlogPost({
      slug,
      title: selected.title.trim(),
      seo_title: selected.seo_title.trim() || undefined,
      seo_description: selected.seo_description.trim() || undefined,
      content: selected.content,
      cover: selected.cover.trim() || undefined,
      status: selected.status,
      lang: selected.lang,
      keywords: selected.keywords.filter(Boolean),
    });

    if (result.ok) {
      setSelected(result.post);
      setOriginalSlug(result.post.slug);
      setPosts((prev) => {
        const others = prev.filter((post) => post.slug !== result.post.slug);
        return [result.post, ...others];
      });
      setNotice(
        result.post.status === 'active'
          ? 'Опубликовано. Статья уже на сайте (кэш сброшен).'
          : result.post.status === 'needs_revision'
            ? 'Сохранено как «Требует правок» — на сайте не появится, пока не исправите.'
            : 'Сохранено как черновик — на сайте не появится, пока не переключите статус.',
      );
    } else {
      setError(result.error);
    }
    setSaving(false);
  };

  const wordCount = selected.content.trim() ? selected.content.trim().split(/\s+/).length : 0;

  return (
    <section aria-labelledby="admin-heading-blog">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-blog" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Блог
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            Статьи хранятся в Supabase и попадают на сайт сразу после сохранения. AI пишет черновик, публикует человек.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={startNew}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
          >
            <Plus size={14} aria-hidden="true" />
            Новая статья
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
          >
            <FileText size={14} aria-hidden="true" />
            Обновить
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-[6px] border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] text-agentos-down">
          {error}
        </p>
      )}
      {notice && (
        <p className="mb-4 rounded-[6px] border border-agentos-up/30 bg-agentos-up/5 px-3 py-2 text-[12.5px] text-agentos-upText">
          {notice}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        {/* Список статей */}
        <aside className="lg:sticky lg:top-20 lg:self-start">
          {loading ? (
            <p className="inline-flex items-center gap-2 py-6 text-[12.5px] text-agentos-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Загружаем статьи…
            </p>
          ) : posts.length === 0 ? (
            <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-4 py-6 text-center">
              <p className="text-[12.5px] text-agentos-muted">
                Статей пока нет. Сгенерируйте черновик или создайте пустую статью.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-agentos-line overflow-hidden rounded-[8px] border border-agentos-line bg-agentos-card">
              {posts.map((post) => {
                const isActive = post.slug === originalSlug;
                const issues = Array.isArray(post.review_issues) ? post.review_issues : [];
                const issuesOpen = openIssues === post.slug;
                return (
                  <li key={post.slug} className={isActive ? 'bg-agentos-soft' : undefined}>
                    <div className="flex w-full items-start gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => pick(post)}
                        className="min-w-0 flex-1 text-left transition-colors"
                      >
                        <span className="block truncate text-[12.5px] font-medium text-agentos-ink">{post.title}</span>
                        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-agentos-subtle">
                          {post.lang === 'en' ? '/en/blog/' : '/blog/'}
                          {post.slug}
                        </span>
                        <span className="mt-1 block text-[10.5px] text-agentos-faint">{formatDate(post.updated_at)}</span>
                      </button>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[10px] ${
                            post.status === 'active'
                              ? 'border-agentos-up/30 bg-agentos-up/10 text-agentos-upText'
                              : post.status === 'needs_revision'
                                ? 'border-agentos-down/30 bg-agentos-down/10 text-agentos-down'
                                : 'border-agentos-line bg-agentos-bg text-agentos-muted'
                          }`}
                        >
                          {post.status === 'active'
                            ? 'опубликован'
                            : post.status === 'needs_revision'
                              ? 'на правках'
                              : 'черновик'}
                        </span>
                        <span className="rounded-full border border-agentos-line px-1.5 py-0.5 text-[10px] text-agentos-muted">
                          {LANG_LABEL[post.lang]}
                        </span>
                        {post.review_status === 'fail' && (
                          <button
                            type="button"
                            onClick={() => setOpenIssues(issuesOpen ? null : post.slug)}
                            aria-expanded={issuesOpen}
                            title="Показать замечания критика"
                            className="inline-flex items-center gap-1 rounded-full border border-agentos-down/30 bg-agentos-down/10 px-1.5 py-0.5 text-[10px] font-medium text-agentos-down transition-colors hover:bg-agentos-down/20"
                          >
                            Требует правок
                            <span aria-hidden="true">{issuesOpen ? '▴' : '▾'}</span>
                          </button>
                        )}
                        {post.review_status === 'pass' && (
                          <span className="rounded-full border border-agentos-up/30 bg-agentos-up/10 px-1.5 py-0.5 text-[10px] font-medium text-agentos-upText">
                            Проверено
                          </span>
                        )}
                      </div>
                    </div>

                    {post.review_status === 'fail' && issuesOpen && (
                      <div className="border-t border-agentos-line bg-agentos-bg/60 px-3 py-2">
                        {issues.length > 0 ? (
                          <ul className="space-y-1">
                            {issues.map((issue, index) => (
                              <li key={index} className="flex gap-1.5 text-[11px] leading-[1.5] text-agentos-down">
                                <span aria-hidden="true">•</span>
                                <span>{issue}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[11px] leading-[1.5] text-agentos-muted">
                            Критик не сохранил замечания — перепроверьте статью вручную.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Редактор */}
        <div className="min-w-0 space-y-4">
          {/* SEO-стратег: темы под нишу → карточка → генерация одним кликом */}
          <div className="rounded-[8px] border border-agentos-line bg-agentos-card p-4">
            <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-agentos-ink">
              <Target size={14} aria-hidden="true" />
              SEO-Стратег
            </h3>
            <p className="mt-1 max-w-[560px] text-[11.5px] leading-[1.55] text-agentos-muted">
              Пять тем под нишу и язык — с частотным запросом и углом подачи. «Написать черновик» сразу отправит тему в генератор.
            </p>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="block">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Ниша</span>
                <select
                  value={niche}
                  onChange={(event) => {
                    setNiche(event.target.value as BlogNiche);
                    // Темы предлагались под другую нишу — старые карточки вводят в заблуждение.
                    setTopics([]);
                    setTopicsError('');
                  }}
                  className="mt-1 h-9 w-[136px] rounded-[6px] border border-agentos-line bg-agentos-bg px-2 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                >
                  <option value="dental">Клиника</option>
                  <option value="hotel">Отель</option>
                  <option value="saas">SaaS</option>
                </select>
              </label>

              <label className="block">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Язык</span>
                <select
                  value={seoLang}
                  onChange={(event) => {
                    setSeoLang(event.target.value as BlogLang);
                    setTopics([]);
                    setTopicsError('');
                  }}
                  className="mt-1 h-9 w-[84px] rounded-[6px] border border-agentos-line bg-agentos-bg px-2 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                >
                  <option value="ru">RU</option>
                  <option value="en">EN</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => void onSuggestTopics()}
                disabled={topicsLoading}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[12.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-60"
              >
                {topicsLoading ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Search size={14} aria-hidden="true" />
                )}
                {topicsLoading ? 'Ищем темы…' : 'Предложить темы'}
              </button>
            </div>

            {topicsError && (
              <p
                role="alert"
                className="mt-3 rounded-[6px] border border-agentos-down/30 bg-agentos-down/5 px-2.5 py-1.5 text-[11.5px] text-agentos-down"
              >
                {topicsError}
              </p>
            )}

            {topics.length > 0 && (
              <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {topics.map((idea) => {
                  const drafting = draftingTopic === idea.title;
                  return (
                    <li
                      key={`${idea.keyword}-${idea.title}`}
                      className="flex flex-col rounded-[8px] border border-agentos-line bg-agentos-bg p-3"
                    >
                      <p className="text-[12.5px] font-semibold leading-[1.4] text-agentos-ink">{idea.title}</p>
                      <span className="mt-2 inline-flex w-fit max-w-full items-center gap-1 rounded-full border border-agentos-line bg-agentos-card px-2 py-0.5 text-[10.5px] text-agentos-muted">
                        <Search size={10} className="shrink-0" aria-hidden="true" />
                        <span className="break-words">{idea.keyword}</span>
                      </span>
                      <p className="mt-2 flex-1 text-[11px] leading-[1.55] text-agentos-subtle">{idea.angle}</p>
                      <button
                        type="button"
                        onClick={() => void writeDraftFromTopic(idea)}
                        disabled={generating}
                        aria-label={`Написать черновик: ${idea.title}`}
                        className="mt-3 inline-flex h-8 w-fit items-center gap-1.5 rounded-[6px] border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-60"
                      >
                        {drafting ? (
                          <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <PenLine size={12} aria-hidden="true" />
                        )}
                        {drafting ? 'Пишем…' : 'Написать черновик'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="rounded-[8px] border border-agentos-line bg-agentos-card p-4">
            <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-agentos-ink">
              <Sparkles size={14} aria-hidden="true" />
              Сгенерировать AI-пост
            </h3>
            <p className="mt-1 text-[11.5px] leading-[1.55] text-agentos-muted">
              Тема и аудитория уходят в модель; обратно приходит черновик со структурой, SEO-заголовком и описанием.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
              <input
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="Тема: сколько стоит сайт для стоматологии в Тбилиси"
                className="h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
              />
              <input
                value={audience}
                onChange={(event) => setAudience(event.target.value)}
                placeholder="Аудитория (необязательно)"
                className="h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
              />
            </div>
            <button
              type="button"
              onClick={() => void onGenerate()}
              disabled={generating}
              className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-agentos-ink px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:opacity-60"
            >
              {generating ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
              {generating ? 'Генерируем…' : 'Сгенерировать'}
            </button>
          </div>

          {selected.review_status === 'fail' && (
            <div className="rounded-[8px] border border-agentos-down/30 bg-agentos-down/5 p-4">
              <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-agentos-down">
                Критик нашёл замечания
              </h3>
              {selected.review_issues && selected.review_issues.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {selected.review_issues.map((issue, index) => (
                    <li key={index} className="flex gap-1.5 text-[11.5px] leading-[1.55] text-agentos-ink">
                      <span aria-hidden="true">•</span>
                      <span>{issue}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11.5px] leading-[1.55] text-agentos-muted">
                  Замечания не сохранились — перепроверьте статью вручную.
                </p>
              )}
              <p className="mt-2 text-[11px] leading-[1.5] text-agentos-muted">
                Исправьте текст и сохраните статью. Отметка критика обновится при следующей генерации.
              </p>
            </div>
          )}

          <div className="rounded-[8px] border border-agentos-line bg-agentos-card p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Заголовок</span>
                <input
                  value={selected.title}
                  onChange={(event) => patch('title', event.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>

              <label className="block">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Slug</span>
                <input
                  value={selected.slug}
                  onChange={(event) => patch('slug', event.target.value)}
                  placeholder={slugifyClient(selected.title) || 'url-stati'}
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 font-mono text-[12px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>

              <label className="block">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Статус</span>
                <select
                  value={selected.status}
                  onChange={(event) => patch('status', event.target.value as BlogStatus)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                >
                  <option value="draft">Черновик</option>
                  <option value="active">Опубликован</option>
                  <option value="needs_revision">Требует правок</option>
                </select>
              </label>

              <label className="block">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">Язык</span>
                <select
                  value={selected.lang}
                  onChange={(event) => patch('lang', event.target.value as BlogLang)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                >
                  <option value="ru">RU — /blog</option>
                  <option value="en">EN — /en/blog</option>
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">SEO Title</span>
                <input
                  value={selected.seo_title}
                  onChange={(event) => patch('seo_title', event.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">SEO Description</span>
                <textarea
                  value={selected.seo_description}
                  onChange={(event) => patch('seo_description', event.target.value)}
                  rows={2}
                  className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 py-2 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                  Ключевые слова (через запятую)
                </span>
                <input
                  value={selected.keywords.join(', ')}
                  onChange={(event) =>
                    patch(
                      'keywords',
                      event.target.value
                        .split(',')
                        .map((word) => word.trim().toLowerCase())
                        .filter(Boolean),
                    )
                  }
                  className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 text-[12.5px] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="flex items-center justify-between text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                  Текст (Markdown)
                  <span className="normal-case tracking-normal text-agentos-faint">{wordCount} слов</span>
                </span>
                <textarea
                  value={selected.content}
                  onChange={(event) => patch('content', event.target.value)}
                  rows={18}
                  spellCheck={false}
                  className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-2.5 py-2 font-mono text-[12px] leading-[1.6] text-agentos-ink outline-none focus:border-agentos-ink/40"
                />
              </label>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line pt-3">
              <p className="text-[11px] text-agentos-faint">
                {dirty ? 'Есть несохранённые изменения' : 'Изменений нет'}
                {originalSlug ? ` · создано ${formatDate(posts.find((p) => p.slug === originalSlug)?.created_at ?? '')}` : ''}
              </p>
              <div className="flex gap-2">
                {originalSlug && (
                  <button
                    type="button"
                    onClick={() => {
                      const existing = posts.find((post) => post.slug === originalSlug);
                      if (existing) pick(existing);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-agentos-line px-3 text-[12px] text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Отменить правки
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onSave()}
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-agentos-ink px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:opacity-60"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
                  {saving ? 'Сохраняем…' : 'Сохранить'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
