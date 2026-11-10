/**
 * Тексты Контент-центра. Отдельный словарь, как у «Настроек» и Developer Mode:
 * экран один, строк много, а `lib/admin-i18n.ts` уже большой.
 *
 * Подписи кнопок — не длиннее двух слов; это проверяет `check:buttons` и
 * правило `docs/ui/RULES.md` §1.
 */

export interface ContentCenterMessages {
  heading: string;
  subtitle: string;
  readOnly: string;
  refresh: string;
  loading: string;
  retry: string;
  unavailable: string;
  errorTitle: string;
  ruleLabel: string;
  ruleSummary: (days: string, time: string, timezone: string) => string;
  autoOn: string;
  autoOff: string;
  paused: string;
  stats: {
    inbox: string;
    next: string;
    published30d: string;
    attention: string;
    noNext: string;
  };
  inbox: {
    heading: string;
    hint: string;
    emptyTitle: string;
    emptyText: string;
    all: string;
    ideas: string;
    queued: string;
    count: (count: number) => string;
  };
  calendar: {
    heading: string;
    hint: string;
    legendNext: string;
    legendFree: string;
    weekLabel: (index: number) => string;
    weekRange: (start: string, end: string) => string;
    free: string;
    past: string;
    next: string;
    offScheduleHeading: string;
    offScheduleHint: string;
    emptyTitle: string;
    emptyText: string;
  };
  drawer: {
    title: string;
    close: string;
    status: string;
    schedule: string;
    created: string;
    language: string;
    keyword: string;
    keywords: string;
    article: string;
    open: string;
    why: string;
    whyText: string;
    noSlot: string;
    notPublished: string;
  };
  statuses: {
    idea: string;
    queued: string;
    draft: string;
    writing: string;
    review: string;
    scheduled: string;
    ready: string;
    published: string;
    failed: string;
    archived: string;
  };
  sources: {
    db: string;
    mixed: string;
    files: string;
  };
  published: {
    heading: string;
    empty: string;
  };
}

export const CONTENT_CENTER_RU: ContentCenterMessages = {
  heading: 'Контент-центр',
  subtitle:
    'Темы, слоты и публикации в одном месте. Сейчас — только просмотр: очередь и генерация появятся в следующей фазе.',
  readOnly: 'Только просмотр',
  refresh: 'Обновить',
  loading: 'Собираем Контент-центр…',
  retry: 'Повторить',
  unavailable: 'API админки недоступен. Откройте серверную версию сайта.',
  errorTitle: 'Не удалось загрузить данные',
  ruleLabel: 'Расписание',
  ruleSummary: (days, time, timezone) => `${days} · ${time} · ${timezone}`,
  autoOn: 'Автопубликация включена',
  autoOff: 'Автопубликация выключена',
  paused: 'Пауза',
  stats: {
    inbox: 'Входящие',
    next: 'Следующая публикация',
    published30d: 'За 30 дней',
    attention: 'Требуют внимания',
    noNext: 'Слотов нет',
  },
  inbox: {
    heading: 'Входящие',
    hint: 'Темы и черновики, которые ещё не получили слот. Пока только чтение.',
    emptyTitle: 'Входящие пусты',
    emptyText:
      'Здесь появятся темы со статусами idea и queued. Добавление и генерация — в следующей фазе.',
    all: 'Все',
    ideas: 'Идеи',
    queued: 'Очередь',
    count: (count) => {
      const mod10 = count % 10;
      const mod100 = count % 100;
      const word =
        mod10 === 1 && mod100 !== 11
          ? 'тема'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'темы'
            : 'тем';
      return `${count} ${word}`;
    },
  },
  calendar: {
    heading: 'Календарь',
    hint: 'Четыре недели вперёд. Вторник и четверг, 10:00 по Тбилиси.',
    legendNext: 'Следующая',
    legendFree: 'Свободно',
    weekLabel: (index) => `Неделя ${index}`,
    weekRange: (start, end) => `${start} — ${end}`,
    free: 'Свободно',
    past: 'Прошло',
    next: 'Следующая',
    offScheduleHeading: 'Вне расписания',
    offScheduleHint:
      'Исторические даты, которые не совпадают с днями правила. Показаны как есть, без переноса.',
    emptyTitle: 'Слотов пока нет',
    emptyText: 'Проверьте настройки расписания: дни, время и часовой пояс.',
  },
  drawer: {
    title: 'Детали статьи',
    close: 'Закрыть',
    status: 'Статус',
    schedule: 'Слот',
    created: 'Создано',
    language: 'Язык',
    keyword: 'Ключевой запрос',
    keywords: 'Ключевые слова',
    article: 'Статья',
    open: 'Открыть',
    why: 'Почему этот слот',
    whyText:
      'Слот назначен правилом: дни Вт/Чт, 10:00 Тбилиси. Если дата вне правила, она помечена как «вне расписания».',
    noSlot: 'Слот ещё не назначен',
    notPublished: 'Ещё не опубликована',
  },
  statuses: {
    idea: 'Идея',
    queued: 'В очереди',
    draft: 'Черновик',
    writing: 'Пишется',
    review: 'На проверке',
    scheduled: 'Запланирована',
    ready: 'Готова',
    published: 'Опубликована',
    failed: 'Ошибка',
    archived: 'Архив',
  },
  sources: {
    db: 'Supabase',
    mixed: 'Supabase + файлы',
    files: 'Файлы content/blog',
  },
  published: {
    heading: 'Вышло',
    empty: 'Опубликованных статей пока нет.',
  },
};

export const CONTENT_CENTER_EN: ContentCenterMessages = {
  heading: 'Content center',
  subtitle:
    'Topics, slots and posts in one place. Read-only for now: the queue and generation arrive in the next phase.',
  readOnly: 'Read-only',
  refresh: 'Refresh',
  loading: 'Loading the content center…',
  retry: 'Retry',
  unavailable: 'The admin API is unavailable. Open the server version of the site.',
  errorTitle: 'Could not load the data',
  ruleLabel: 'Schedule',
  ruleSummary: (days, time, timezone) => `${days} · ${time} · ${timezone}`,
  autoOn: 'Auto-publish is on',
  autoOff: 'Auto-publish is off',
  paused: 'Paused',
  stats: {
    inbox: 'Inbox',
    next: 'Next post',
    published30d: 'Last 30 days',
    attention: 'Needs attention',
    noNext: 'No slots',
  },
  inbox: {
    heading: 'Inbox',
    hint: 'Topics and drafts without a slot yet. Read-only for now.',
    emptyTitle: 'The inbox is empty',
    emptyText:
      'Topics with the idea and queued states will appear here. Adding and generation come next.',
    all: 'All',
    ideas: 'Ideas',
    queued: 'Queue',
    count: (count) => (count === 1 ? '1 topic' : `${count} topics`),
  },
  calendar: {
    heading: 'Calendar',
    hint: 'Four weeks ahead. Tuesday and Thursday, 10:00 Tbilisi time.',
    legendNext: 'Next',
    legendFree: 'Free',
    weekLabel: (index) => `Week ${index}`,
    weekRange: (start, end) => `${start} – ${end}`,
    free: 'Free',
    past: 'Past',
    next: 'Next',
    offScheduleHeading: 'Off schedule',
    offScheduleHint:
      'Historical dates that do not match the rule. Shown as they are, not moved.',
    emptyTitle: 'No slots yet',
    emptyText: 'Check the schedule settings: days, time and timezone.',
  },
  drawer: {
    title: 'Post details',
    close: 'Close',
    status: 'Status',
    schedule: 'Slot',
    created: 'Created',
    language: 'Language',
    keyword: 'Primary keyword',
    keywords: 'Keywords',
    article: 'Article',
    open: 'Open',
    why: 'Why this slot',
    whyText:
      'The slot comes from the rule: Tue/Thu, 10:00 Tbilisi. A date outside the rule is marked “off schedule”.',
    noSlot: 'No slot assigned yet',
    notPublished: 'Not published yet',
  },
  statuses: {
    idea: 'Idea',
    queued: 'Queued',
    draft: 'Draft',
    writing: 'Writing',
    review: 'In review',
    scheduled: 'Scheduled',
    ready: 'Ready',
    published: 'Published',
    failed: 'Failed',
    archived: 'Archived',
  },
  sources: {
    db: 'Supabase',
    mixed: 'Supabase + files',
    files: 'content/blog files',
  },
  published: {
    heading: 'Published',
    empty: 'No published posts yet.',
  },
};
