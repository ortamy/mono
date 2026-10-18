/**
 * Превью «живой диалог с контекстом» для кейса support-furniture.
 *
 * Три колонки в одном мокапе браузера:
 *   слева — список диалогов (25%), посередине — активный чат с Ольгой (50%),
 *   справа — контекст агента (25%). Тёмная тема на токенах --d-*,
 *   иконки Lucide, зависимостей не добавляет. Контент — мок.
 *
 * Всё в cqw и без брейкпоинтов: мокап — «скриншот» десктопного приложения
 * оператора, при 375px он просто уменьшается целиком, а не перекладывается.
 * Размеры компактные, чтобы все сообщения, фото-миниатюра и «печатает»
 * помещались в фиксированную высоту мокапа (aspect 16/10) без скролла.
 */
import type { LucideIcon } from 'lucide-react';
import {
  Bot,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  Shield,
  User,
} from 'lucide-react';

interface Dialog {
  id: string;
  name: string;
  last: string;
  time: string;
  active?: boolean;
  unread?: boolean;
}

interface Message {
  from: 'user' | 'agent' | 'system';
  text: string;
  time: string;
  photo?: boolean;
  typing?: boolean;
}

const DIALOGS: Dialog[] = [
  {
    id: 'olga',
    name: 'Ольга Ковалёва',
    last: 'Спасибо! Адрес доставки обновлён',
    time: '14:09',
    active: true,
    unread: true,
  },
  {
    id: 'igor',
    name: 'Игорь Морозов',
    last: 'Когда привезут диван «мокко»?',
    time: 'вчера',
  },
  {
    id: 'marina',
    name: 'Марина Смирнова',
    last: 'Возврат кресла — как оформить?',
    time: 'вчера',
  },
  { id: 'petr', name: 'Пётр Орлов', last: 'График работы в выходные', time: 'пн' },
];

const MESSAGES: Message[] = [
  { from: 'user', text: 'Где мой заказ?', time: '14:02' },
  { from: 'agent', text: 'Заказ #1842 у грузчиков — сегодня до 18:00.', time: '14:03' },
  { from: 'user', text: 'А диван тёмно-зелёный?', time: '14:04' },
  {
    from: 'agent',
    text: 'Да, цвет «мокко» — присылаю фото.',
    time: '14:05',
    photo: true,
  },
  { from: 'system', text: 'Агент ищет в 1С… Найдено 3 заказа', time: '14:05' },
  { from: 'user', text: 'А доставка в Казань?', time: '14:06' },
  { from: 'agent', text: 'Доставка в Казань — 2 дня, 1500 ₽', time: '14:07' },
  { from: 'user', text: 'Спасибо!', time: '14:08' },
  { from: 'agent', text: 'Пожалуйста! Если что — пишите', time: '14:09', typing: true },
];

const QUICK_REPLIES = ['Где заказ?', 'Условия доставки', 'Возврат'];

const SOURCES = [
  { label: '1С (заказы)', icon: Search },
  { label: 'База знаний (доставка)', icon: Shield },
  { label: 'Каталог (цвета)', icon: User },
];

const ACTIONS = ['Открыть заказ', 'Показать фото', 'Передать оператору'];

const HISTORY = [
  { label: 'Диалогов за сегодня', value: '3' },
  { label: 'Среднее время ответа', value: '8 сек' },
];

/* Зелёный «онлайн»-цвет из палитры agentos. */
const UP = '#16a34a';

/* Аватар собеседника: иконка в кружке + опциональная зелёная точка онлайн. */
function PeerAvatar({
  icon: Icon,
  online = false,
  size = '2.3cqw',
  iconSize = '1.15cqw',
}: {
  icon: LucideIcon;
  online?: boolean;
  size?: string;
  iconSize?: string;
}) {
  return (
    <span className="relative shrink-0" aria-hidden>
      <span
        className="flex items-center justify-center rounded-full"
        style={{
          width: size,
          height: size,
          background: 'var(--d-ink)',
          color: 'var(--d-bg)',
        }}
      >
        <Icon size={iconSize} strokeWidth={1.5} />
      </span>
      {online && (
        <span
          className="absolute right-[-1px] bottom-[-1px] h-[0.7cqw] w-[0.7cqw] rounded-full border-[1px] border-[var(--d-bg)]"
          style={{ background: UP }}
        />
      )}
    </span>
  );
}

/* Одна строка диалога слева. */
function DialogRow({ d }: { d: Dialog }) {
  return (
    <div
      className={`flex cursor-pointer select-none items-center gap-[1cqw] px-[2cqw] py-[1.35cqw] transition-colors ${
        d.active ? 'bg-[var(--d-card)]' : 'hover:bg-[var(--d-card)]/60'
      }`}
    >
      <PeerAvatar icon={User} online={d.active} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-[0.5cqw]">
          <span className="truncate text-[1.25cqw] font-semibold text-[var(--d-ink)]">
            {d.name}
          </span>
          {d.unread && (
            <span
              className="flex shrink-0 items-center justify-center h-[1.3cqw] min-w-[1.3cqw] rounded-full px-[0.3cqw] text-[var(--d-bg)] font-bold text-[8px]"
              style={{ background: 'var(--d-ink)' }}
              aria-label="непрочитанные"
            >
              1
            </span>
          )}
        </div>
        <div className="truncate text-[1.05cqw] text-[var(--d-muted)]">{d.last}</div>
      </div>
      <span className="shrink-0 text-[0.9cqw] text-[var(--d-faint)]">{d.time}</span>
    </div>
  );
}

/* Сообщение чата. Время — внутри пузыря справа, чтобы не добавлять высоту. */
function MessageBubble({ m }: { m: Message }) {
  const user = m.from === 'user';

  if (m.from === 'system') {
    return (
      <div className="self-center">
        <span className="inline-flex items-baseline gap-[0.8cqw] rounded-[9999px] border border-[var(--d-line)] bg-[var(--d-card)] px-[1.5cqw] py-[0.5cqw] text-[1.05cqw] leading-[1.35] text-[var(--d-muted)]">
          {m.text}
          <span className="text-[0.85cqw] text-[var(--d-faint)]">{m.time}</span>
        </span>
      </div>
    );
  }

  const typing = m.typing ? (
    <span className="inline-flex items-center gap-[0.5cqw] pl-[0.4cqw]">
      <span className="text-[0.95cqw] text-[var(--d-muted)]">печатает</span>
      <span className="flex items-end gap-[0.15cqw]">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-[0.4cqw] w-[0.4cqw] rounded-full bg-[var(--d-muted)] animate-pulse"
            style={{ animationDelay: `${i * 0.18}s` }}
            aria-hidden
          />
        ))}
      </span>
    </span>
  ) : null;

  return (
    <div className={`flex flex-col gap-[0.35cqw] ${user ? 'self-start items-start' : 'self-end items-end'} max-w-[76%]`}>
      <div
        className={`rounded-[1.1cqw] px-[1.3cqw] py-[0.55cqw] text-[1.15cqw] leading-[1.35] ${user
          ? 'border border-[var(--d-line)] bg-[var(--d-card)] text-[var(--d-ink)]'
          : 'bg-[var(--d-ink)] text-[var(--d-bg)]'}`}
      >
        <span className="inline-flex items-center gap-[0.9cqw]">
          {m.photo && (
            <span
              className="flex shrink-0 items-center justify-center rounded-[0.6cqw] border border-black/10 bg-black/[0.06]"
              style={{ width: '3.4cqw', height: '3.4cqw' }}
            >
              <Paperclip size="1.5cqw" strokeWidth={1.5} style={{ color: '#6b7280' }} aria-hidden />
            </span>
          )}
          <span>{m.text}</span>
          <span className={user ? 'text-[0.85cqw] text-[var(--d-faint)]' : 'text-[0.85cqw] text-[#737373]'}>
            {m.time}
          </span>
        </span>
      </div>
      {typing}
    </div>
  );
}

/* Собирает три колонки в одном мокапе. */
export default function SupportOperatorChat() {
  return (
    <div className="flex h-full w-full bg-[var(--d-bg)] text-[var(--d-ink)] font-sans antialiased">
      {/* LEFT: список диалогов, 25% */}
      <aside className="w-[25%] shrink-0 flex flex-col border-r border-[var(--d-line)]">
        <header className="flex shrink-0 items-center gap-[0.8cqw] border-b border-[var(--d-line)] bg-[var(--d-card)] px-[2cqw] py-[1.4cqw]">
          <MessageCircle size="1.5cqw" strokeWidth={1.5} className="text-[var(--d-muted)]" aria-hidden />
          <span className="text-[1.35cqw] font-semibold text-[var(--d-ink)]">Диалоги</span>
        </header>
        <div className="flex-1 min-h-0 overflow-hidden">
          {DIALOGS.map((d) => (
            <DialogRow key={d.id} d={d} />
          ))}
        </div>
      </aside>

      {/* CENTER: активный чат, 50% */}
      <main className="flex-1 min-w-0 flex flex-col bg-[var(--d-bg)]">
        <header className="flex shrink-0 items-center justify-between gap-[1.2cqw] border-b border-[var(--d-line)] bg-[var(--d-card)] px-[2.2cqw] py-[1.3cqw]">
          <div className="flex items-center gap-[1cqw]">
            <PeerAvatar icon={Bot} online size="2.6cqw" iconSize="1.3cqw" />
            <div className="min-w-0">
              <div className="text-[1.4cqw] font-semibold text-[var(--d-ink)]">Ольга Ковалёва</div>
              <div className="text-[1.05cqw] text-[var(--d-muted)]">WhatsApp · ответ за 8 сек</div>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-[0.5cqw] text-[1.05cqw] text-[var(--d-muted)]">
            <span className="h-[0.8cqw] w-[0.8cqw] rounded-full" style={{ background: UP }} aria-hidden />
            онлайн
          </span>
        </header>

        <div className="flex-1 min-w-0 overflow-hidden flex flex-col gap-[0.7cqw] px-[2.2cqw] py-[1.2cqw]">
          {MESSAGES.map((m, i) => (
            <MessageBubble key={i} m={m} />
          ))}
        </div>
        <div className="flex shrink-0 flex-wrap gap-[0.7cqw] px-[2.2cqw] pb-[0.9cqw]">
          {QUICK_REPLIES.map((reply) => (
            <span
              key={reply}
              className="inline-flex items-center gap-[0.5cqw] rounded-[0.9cqw] border border-[var(--d-line)] bg-[var(--d-bg)] px-[1.1cqw] py-[0.55cqw] text-[1.05cqw] text-[var(--d-muted)] hover:bg-[var(--d-card)] transition-colors"
            >
              <MessageCircle size="1cqw" strokeWidth={1.4} aria-hidden />
              {reply}
            </span>
          ))}
        </div>

        <div className="px-[2.2cqw] pb-[0.9cqw]">
          <button
            type="button"
            className="w-full flex items-center justify-center border border-[var(--d-line)] rounded-[1.2cqw] px-[2.2cqw] py-[0.85cqw] text-[1.2cqw] font-semibold text-[var(--d-ink)] hover:bg-[var(--d-card)] transition-colors"
          >
            Передать оператору
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-[0.8cqw] border-t border-[var(--d-line)] bg-[var(--d-card)] px-[2.2cqw] py-[1.2cqw]">
          <button
            type="button"
            className="shrink-0 rounded-[0.9cqw] p-[0.7cqw] hover:bg-[var(--d-soft)] transition-colors"
            aria-label="Прикрепить файл"
          >
            <Paperclip size="1.5cqw" strokeWidth={1.5} className="text-[var(--d-muted)]" aria-hidden />
          </button>
          <input
            className="flex-1 min-w-0 bg-transparent border-none placeholder:text-[var(--d-faint)] text-[1.15cqw] text-[var(--d-ink)] focus:outline-none"
            placeholder="Написать сообщение…"
            aria-label="Сообщение"
          />
          <button
            type="button"
            className="shrink-0 flex items-center gap-[0.5cqw] rounded-[1.2cqw] bg-[var(--d-ink)] px-[1.5cqw] py-[0.8cqw] text-[var(--d-bg)] font-semibold text-[1.1cqw]"
          >
            <Send size="1.2cqw" strokeWidth={1.5} aria-hidden />
            Отправить
          </button>
        </div>
      </main>
      {/* RIGHT: контекст агента, 25% */}
      <aside className="w-[25%] shrink-0 flex flex-col border-l border-[var(--d-line)] bg-[var(--d-soft)]">
        <div className="flex shrink-0 items-center gap-[0.8cqw] border-b border-[var(--d-line)] px-[2cqw] py-[1.4cqw]">
          <Shield size="1.5cqw" strokeWidth={1.5} className="text-[var(--d-muted)]" aria-hidden />
          <span className="text-[1.35cqw] font-semibold text-[var(--d-ink)]">Контекст агента</span>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden px-[2cqw] py-[1.2cqw] space-y-[1.4cqw]">
          {/* Источники */}
          <div>
            <div className="text-[0.95cqw] uppercase tracking-[0.12em] text-[var(--d-faint)]">Источники</div>
            <ul className="mt-[0.6cqw]">
              {SOURCES.map(({ label, icon: Icon }, i) => (
                <li
                  key={label}
                  className={`flex items-center gap-[0.9cqw] px-[1cqw] py-[0.85cqw] ${
                    i < SOURCES.length - 1 ? 'border-b border-[var(--d-line)]' : ''
                  }`}
                >
                  <Icon size="1.4cqw" strokeWidth={1.5} className="shrink-0 text-[var(--d-muted)]" aria-hidden />
                  <span className="min-w-0 flex-1 text-[1.1cqw] leading-[1.3] text-[var(--d-ink)]">{label}</span>
                  <span className="shrink-0 flex items-center gap-[0.4cqw] text-[0.9cqw] text-agentos-up">
                    <span className="h-[0.85cqw] w-[0.85cqw] rounded-full" style={{ background: UP }} aria-hidden />
                    активно
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Уверенность */}
          <div>
            <div className="text-[0.95cqw] uppercase tracking-[0.12em] text-[var(--d-faint)]">Уверенность</div>
            <span className="mt-[0.6cqw] inline-flex items-center gap-[0.7cqw] rounded-full border border-agentos-up/20 bg-agentos-up/10 px-[1.4cqw] py-[0.55cqw]">
              <span className="h-[1cqw] w-[1cqw] rounded-full" style={{ background: UP }} aria-hidden />
              <span className="text-[1.15cqw] font-semibold text-agentos-up">0.94</span>
            </span>
            <span className="ml-[1cqw] text-[0.95cqw] text-[var(--d-muted)]">ответ агента</span>
          </div>

          {/* Действия */}
          <div>
            <div className="text-[0.95cqw] uppercase tracking-[0.12em] text-[var(--d-faint)]">Действия</div>
            <div className="mt-[0.6cqw] flex flex-col gap-[0.7cqw]">
              {ACTIONS.map((action) => (
                <button
                  key={action}
                  type="button"
                  className="w-full border border-[var(--d-line)] rounded-[1cqw] bg-[var(--d-card)] px-[1.8cqw] py-[0.85cqw] text-[1.1cqw] font-semibold text-[var(--d-ink)] hover:bg-[var(--d-card)]/80 transition-colors"
                >
                  {action}
                </button>
              ))}
            </div>
          </div>

          {/* История */}
          <div>
            <div className="text-[0.95cqw] uppercase tracking-[0.12em] text-[var(--d-faint)]">История</div>
            <div className="mt-[0.6cqw] space-y-[0.7cqw]">
              {HISTORY.map(({ label, value }) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-[1cqw] px-[1cqw] py-[0.75cqw] border border-[var(--d-line)] rounded-[1cqw] bg-[var(--d-card)]"
                >
                  <span className="text-[0.95cqw] text-[var(--d-faint)]">{label}</span>
                  <span className="text-[1.15cqw] font-semibold tabular-nums text-[var(--d-ink)]">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

