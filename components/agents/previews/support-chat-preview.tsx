/**
 * Превью кейса support-furniture — «живой» чат оператора как Intercom.
 * Тёмная тема (mono-tokens DARK), три колонки 25/50/25:
 *   слева — список диалогов, по центру — чат с Ольгой,
 *   справа — контекст агента (источники, уверенность, действия).
 *
 * Размеры в cqw — мокап целиком масштабируется и на 375px (см. chat-preview).
 * Цвета инлайновые: превью — «скриншот» чужого продукта.
 */
import type { LucideIcon } from 'lucide-react';
import {
  Bot,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  Search,
  Send,
  Shield,
  User,
} from 'lucide-react';
import { DARK } from '@/components/design/previews/mono-tokens';

/** Зелёный «онлайн» / уверенность — токен agentos.up (#16A34A). */
const OK = '#16a34a';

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
}

const DIALOGS: Dialog[] = [
  { id: 'olga', name: 'Ольга', last: 'Спасибо!', time: '14:09', active: true, unread: true },
  { id: 'igor', name: 'Игорь', last: 'Когда привезут диван?', time: '13:40' },
  { id: 'marina', name: 'Марина', last: 'Возврат кресла — как?', time: 'вчера' },
  { id: 'petr', name: 'Пётр', last: 'График работы в выходные', time: 'пн' },
];

const MESSAGES: Message[] = [
  { from: 'user', text: 'Где мой заказ?', time: '14:02' },
  { from: 'agent', text: 'Заказ #1842 у грузчиков — сегодня до 18:00.', time: '14:03' },
  { from: 'user', text: 'А диван тёмно-зелёный?', time: '14:04' },
  { from: 'agent', text: 'Да, цвет «мокко» — присылаю фото.', time: '14:05', photo: true },
  { from: 'system', text: 'Агент ищет в 1С… Найдено 3 заказа', time: '14:05' },
  { from: 'user', text: 'А доставка в Казань?', time: '14:06' },
  { from: 'agent', text: 'Доставка в Казань — 2 дня, 1500 ₽.', time: '14:07' },
  { from: 'user', text: 'Спасибо!', time: '14:08' },
  { from: 'agent', text: 'Пожалуйста!', time: '14:09' },
];

const QUICK_REPLIES = ['Где заказ?', 'Условия доставки', 'Возврат'];

const SOURCES: { label: string; icon: LucideIcon }[] = [
  { label: '1С', icon: Search },
  { label: 'База знаний', icon: FileText },
  { label: 'Каталог', icon: Shield },
];

function PeerAvatar({
  icon: Icon,
  online = false,
  size = '2.4cqw',
  iconSize = '1.2cqw',
}: {
  icon: LucideIcon;
  online?: boolean;
  size?: string;
  iconSize?: string;
}) {
  const C = DARK;
  return (
    <span className="relative shrink-0" aria-hidden>
      <span
        className="flex items-center justify-center rounded-full"
        style={{ width: size, height: size, background: C.ink, color: C.bg }}
      >
        <Icon size={iconSize} strokeWidth={1.5} />
      </span>
      {online ? (
        <span
          className="absolute bottom-[-1px] right-[-1px] h-[0.7cqw] w-[0.7cqw] rounded-full"
          style={{ background: OK, border: `1px solid ${C.bg}` }}
        />
      ) : null}
    </span>
  );
}

export default function SupportOperatorChat() {
  const C = DARK;
  return (
    <div className="flex h-full w-full" style={{ background: C.bg, color: C.ink }}>
      {/* ЛЕВАЯ: список диалогов, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-r"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="flex items-center gap-[0.7cqw] text-[1.35cqw] font-semibold">
            <MessageCircle size="1.4cqw" strokeWidth={1.6} style={{ color: C.muted }} aria-hidden />
            Диалоги
          </span>
          <span className="text-[0.9cqw]" style={{ color: C.faint }}>
            4
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {DIALOGS.map((d) => (
            <div
              key={d.id}
              className="flex min-h-0 flex-1 cursor-pointer select-none items-center gap-[1cqw] px-[2cqw]"
              style={d.active ? { background: C.bg } : undefined}
            >
              <PeerAvatar icon={User} online={d.active} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-[0.5cqw]">
                  <span className="truncate text-[1.2cqw] font-semibold">{d.name}</span>
                  {d.unread ? (
                    <span
                      className="flex h-[1.3cqw] min-w-[1.3cqw] shrink-0 items-center justify-center rounded-full px-[0.3cqw] text-[8px] font-bold"
                      style={{ background: C.ink, color: C.bg }}
                      aria-label="непрочитанные"
                    >
                      1
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-[1.05cqw]" style={{ color: C.muted }}>
                  {d.last}
                </span>
              </span>
              <span className="shrink-0 text-[0.9cqw]" style={{ color: C.faint }}>
                {d.time}
              </span>
            </div>
          ))}
        </div>
      </aside>
      {/* ЦЕНТРАЛЬНАЯ: активный чат, 50% */}
      <main className="flex min-w-0 flex-1 flex-col" style={{ background: C.bg }}>
        <div
          className="flex shrink-0 items-center justify-between gap-[1.2cqw] border-b px-[2.2cqw] py-[1.3cqw]"
          style={{ borderColor: C.line, background: C.panel }}
        >
          <div className="flex min-w-0 items-center gap-[1cqw]">
            <PeerAvatar icon={Bot} online size="2.6cqw" iconSize="1.3cqw" />
            <span className="min-w-0">
              <span className="block truncate text-[1.4cqw] font-semibold">Ольга</span>
              <span className="block truncate text-[1.05cqw]" style={{ color: C.muted }}>
                WhatsApp · ответ за 8 сек
              </span>
            </span>
          </div>
          <span className="flex shrink-0 items-center gap-[0.5cqw] text-[1.05cqw]" style={{ color: C.muted }}>
            <span className="h-[0.8cqw] w-[0.8cqw] rounded-full" style={{ background: OK }} aria-hidden />
            онлайн
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-end gap-[0.55cqw] overflow-hidden px-[2.2cqw] py-[1cqw]">
          {MESSAGES.map((m, i) => {
            if (m.from === 'system') {
              return (
                <div key={i} className="self-center">
                  <span
                    className="inline-flex items-center gap-[0.6cqw] rounded-full border px-[1.3cqw] py-[0.4cqw] text-[1cqw]"
                    style={{ borderColor: C.line, background: C.panel, color: C.muted }}
                  >
                    <Search size="1cqw" strokeWidth={1.8} aria-hidden />
                    {m.text}
                  </span>
                </div>
              );
            }
            const user = m.from === 'user';
            return (
              <div key={i} className={`flex max-w-[82%] ${user ? 'self-start' : 'self-end'}`}>
                <div
                  className="rounded-[1.1cqw] px-[1.2cqw] py-[0.5cqw] text-[1.1cqw] leading-[1.35]"
                  style={user ? { background: C.soft, color: C.ink } : { background: C.ink, color: C.bg }}
                >
                  <span className="inline-flex items-center gap-[0.8cqw]">
                    {m.photo ? (
                      <span
                        className="flex h-[2.8cqw] w-[2.8cqw] shrink-0 items-center justify-center rounded-[0.55cqw]"
                        style={{ background: user ? C.panel : 'rgba(10,10,11,0.12)' }}
                        aria-hidden
                      >
                        <ImageIcon size="1.4cqw" strokeWidth={1.6} />
                      </span>
                    ) : null}
                    <span>{m.text}</span>
                    <span className="shrink-0 text-[0.8cqw] tabular-nums" style={{ color: user ? C.faint : '#737373' }}>
                      {m.time}
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
          <div className="flex items-center gap-[0.55cqw] pl-[0.3cqw]">
            <span className="text-[0.95cqw]" style={{ color: C.muted }}>
              печатает
            </span>
            <span className="flex items-end gap-[0.15cqw]" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-[0.4cqw] w-[0.4cqw] rounded-full motion-safe:animate-pulse"
                  style={{ background: C.muted, animationDelay: `${i * 0.18}s` }}
                />
              ))}
            </span>
          </div>
        </div>
        <div
          className="flex shrink-0 flex-wrap gap-[0.55cqw] border-t px-[2.2cqw] pt-[0.85cqw]"
          style={{ borderColor: C.line }}
        >
          {QUICK_REPLIES.map((reply) => (
            <span
              key={reply}
              className="inline-flex cursor-pointer items-center rounded-full border px-[1.1cqw] py-[0.4cqw] text-[1cqw] transition-opacity hover:opacity-80"
              style={{ borderColor: C.line, color: C.muted, background: C.panel }}
            >
              {reply}
            </span>
          ))}
        </div>
        <div
          className="flex shrink-0 items-center gap-[0.9cqw] px-[2.2cqw] py-[1.1cqw]"
          style={{ background: C.panel }}
        >
          <span className="min-w-0 flex-1 truncate text-[1.15cqw]" style={{ color: C.faint }}>
            Написать сообщение…
          </span>
          <span
            className="flex shrink-0 items-center gap-[0.5cqw] rounded-[1.2cqw] px-[1.5cqw] py-[0.75cqw] text-[1.1cqw] font-semibold"
            style={{ background: C.ink, color: C.bg }}
          >
            <Send size="1.2cqw" strokeWidth={1.5} aria-hidden />
            Отправить
          </span>
        </div>
      </main>
      {/* ПРАВАЯ: контекст агента, 25% */}
      <aside
        className="flex w-[25%] shrink-0 flex-col border-l"
        style={{ borderColor: C.line, background: C.panel }}
      >
        <div
          className="flex shrink-0 items-center border-b px-[2cqw] py-[1.4cqw]"
          style={{ borderColor: C.line }}
        >
          <span className="text-[1.35cqw] font-semibold">Контекст агента</span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-[1.3cqw] overflow-hidden px-[2cqw] py-[1.2cqw]">
          <div>
            <div className="text-[0.9cqw] uppercase tracking-[0.1em]" style={{ color: C.faint }}>
              Источники
            </div>
            <ul className="mt-[0.5cqw]">
              {SOURCES.map((s, i) => (
                <li
                  key={s.label}
                  className={`flex items-center gap-[0.8cqw] px-[0.4cqw] py-[0.75cqw] ${
                    i < SOURCES.length - 1 ? 'border-b' : ''
                  }`}
                  style={{ borderColor: C.lineSoft }}
                >
                  <s.icon size="1.3cqw" strokeWidth={1.6} style={{ color: C.muted }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[1.1cqw]">{s.label}</span>
                  <span className="flex shrink-0 items-center gap-[0.35cqw] text-[0.85cqw]" style={{ color: OK }}>
                    <span className="h-[0.7cqw] w-[0.7cqw] rounded-full" style={{ background: OK }} aria-hidden />
                    активно
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[1cqw] border px-[1.3cqw] py-[1cqw]" style={{ borderColor: C.line, background: C.bg }}>
            <div className="text-[0.9cqw] uppercase tracking-[0.1em]" style={{ color: C.faint }}>
              Уверенность
            </div>
            <div className="mt-[0.25cqw] flex items-baseline gap-[0.6cqw]">
              <span className="text-[3cqw] font-bold leading-none tabular-nums tracking-[-0.05em]" style={{ color: OK }}>
                0.94
              </span>
              <span className="text-[0.95cqw]" style={{ color: C.muted }}>
                ответ агента
              </span>
            </div>
          </div>
          <div>
            <div className="text-[0.9cqw] uppercase tracking-[0.1em]" style={{ color: C.faint }}>
              Действия
            </div>
            <div className="mt-[0.55cqw] flex flex-col gap-[0.55cqw]">
              {['Открыть заказ', 'Показать фото'].map((action) => (
                <span
                  key={action}
                  className="cursor-pointer rounded-[1cqw] border px-[1.4cqw] py-[0.7cqw] text-center text-[1.05cqw] font-semibold transition-opacity hover:opacity-80"
                  style={{ borderColor: C.line, background: C.bg }}
                >
                  {action}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="shrink-0 px-[2cqw] pb-[1.5cqw]">
          <span
            className="flex w-full cursor-pointer items-center justify-center rounded-[1.2cqw] px-[2cqw] py-[1cqw] text-[1.15cqw] font-semibold transition-opacity hover:opacity-85"
            style={{ background: C.ink, color: C.bg }}
          >
            Передать оператору
          </span>
        </div>
      </aside>
    </div>
  );
}
