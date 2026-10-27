/**
 * Внутренние экраны кейсов AI-агентов на дизайн-системе Vercel/shadcn.
 *
 * Каждый кейс (/agents/work/[slug]) показывает четыре экрана; они собраны из
 * UI-кита components/design/agent-ui.tsx (AgentCard, AgentButton, AgentBadge,
 * StatBlock, TerminalPanel, SidebarLayout) с реалистичным контентом — заказы,
 * лиды, SKU, цены, статусы. Блоки намеренно не повторяются между кейсами:
 * поддержка ведёт диалог и логи, продажи — карточки лидов и воронку, контент —
 * партии товаров и генерацию, аналитика — вопросы к данным и SKU, разведка —
 * поток краулера и дайджест.
 *
 * Размеры внутри экрана — в cqw, поэтому каждый экран масштабируется вместе с
 * контейнером страницы кейса (Screen задаёт [container-type:inline-size]).
 * Экран — «скриншот» чужого продукта: цвета заданы жёстко токенами Vercel и не
 * перекрашиваются темой интерфейса. Границу темы ставит Screen через MockFrame
 * с theme="light": без неё отдельные элементы (например пузыри чата) тянут
 * --d-* из .design-scope и в тёмной теме становятся нечитаемыми.
 *
 * Модуль — серверный. График обращений вынесен в agent-quality-chart.tsx:
 * он собирается на CSS-столбиках (без chart-библиотек — recharts вызывал
 * React.createContext и валил prerender) и переиспользуется отдельно от экрана.
 */
import type { ReactNode } from 'react';
import type { AgentPreviewKey } from '@/data/agent-cases';
import {
  AGENT_MONO,
  AGENT_SANS,
  AGENT_THEME,
  AgentAvatar,
  AgentBadge,
  AgentButton,
  AgentCard,
  StatBlock,
  TerminalPanel,
  type TerminalRow,
} from '@/components/design/agent-ui';
import MockFrame from '@/components/design/mock-frame';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  CalendarDays,
  CheckCheck,
  Clock,
  CreditCard,
  Download,
  FileText,
  Globe,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Package,
  Paperclip,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Send,
  Shield,
  Star,
  TrendingDown,
  Truck,
  Wifi,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { QualityChart } from './agent-quality-chart';

const MONO = AGENT_MONO;
const SANS = AGENT_SANS;

/** Обёртка экрана: светлый canvas + контейнер для cqw-масштабирования. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <MockFrame
      theme="light"
      className="relative h-full w-full overflow-hidden [container-type:inline-size]"
      style={{ background: AGENT_THEME.canvas, color: AGENT_THEME.ink }}
    >
      {children}
    </MockFrame>
  );
}

/** Иконка для действия в шапке экрана: по ключевому слову кнопки. */
const ACTION_ICONS: [RegExp, LucideIcon][] = [
  [/выгруз|экспорт/i, Download],
  [/нов/i, Plus],
  [/telegram/i, Send],
  [/amocrm|слот|встреч/i, CalendarDays],
];

/** Верхний колонтитул страницы-экрана: имя продукта, период, действие. */
function ScreenHeader({ brand, period, action }: { brand: string; period?: string; action?: string }) {
  const ActionIcon = action ? ACTION_ICONS.find(([re]) => re.test(action))?.[1] : undefined;
  return (
    <div className="flex items-center justify-between gap-[1.5cqw] px-[2cqw] pt-[1.6cqw]">
      <div className="flex items-center gap-[0.8cqw]">
        <span
          className="flex items-center justify-center rounded-[0.5cqw]"
          style={{ width: '2.2cqw', height: '2.2cqw', background: AGENT_THEME.ink, color: '#fff', fontFamily: SANS, fontSize: '1.1cqw', fontWeight: 700 }}
          aria-hidden
        >
          {brand.slice(0, 1)}
        </span>
        <span style={{ fontFamily: SANS, fontSize: '1.4cqw', fontWeight: 600 }}>{brand}</span>
        {period ? (
          <span style={{ fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>{period}</span>
        ) : null}
      </div>
      {action ? (
        <AgentButton variant="ghost">
          {ActionIcon ? <ActionIcon className="h-[1.1cqw] w-[1.1cqw]" strokeWidth={1.8} aria-hidden /> : null}
          {action}
        </AgentButton>
      ) : null}
    </div>
  );
}

/** Панель «подпись → значение»: строки с hairline-разделителями. */
function Rows({ items, className = '' }: { items: [string, string][]; className?: string }) {
  return (
    <AgentCard className={`flex flex-col justify-between ${className}`}>
      {items.map(([k, v], i) => (
        <div
          key={k}
          className="flex items-center justify-between py-[0.85cqw]"
          style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}
        >
          <span style={{ fontFamily: SANS, fontSize: '1.2cqw', color: AGENT_THEME.charcoal }}>{k}</span>
          <span className="tabular-nums" style={{ fontFamily: MONO, fontSize: '1.15cqw', color: AGENT_THEME.ink, fontWeight: 500 }}>
            {v}
          </span>
        </div>
      ))}
    </AgentCard>
  );
}

/** Горизонтальные столбцы-бары (доли каналов, темы). */
function Bars({ items, title }: { items: [string, string, number][]; title?: string }) {
  const max = Math.max(...items.map((it) => it[2]));
  return (
    <AgentCard className="flex flex-col justify-between gap-[1cqw]">
      {title ? (
        <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
          {title}
        </div>
      ) : null}
      {items.map(([label, value, w]) => (
        <div key={label} className="flex flex-col gap-[0.4cqw]">
          <div className="flex items-center justify-between" style={{ fontSize: '1.15cqw' }}>
            <span style={{ fontFamily: SANS, color: AGENT_THEME.charcoal }}>{label}</span>
            <span className="tabular-nums" style={{ fontFamily: MONO, color: AGENT_THEME.ink, fontWeight: 500 }}>
              {value}
            </span>
          </div>
          <div className="h-[0.6cqw] w-full rounded-full" style={{ background: AGENT_THEME.soft }}>
            <div className="h-full rounded-full" style={{ width: `${(w / max) * 100}%`, background: AGENT_THEME.ink }} />
          </div>
        </div>
      ))}
    </AgentCard>
  );
}

/** Полоса прогресса 0–100: ink на soft, без CSS-переменных страницы. */
function Progress({ value }: { value: number }) {
  const w = Math.max(0, Math.min(100, value));
  return (
    <div className="h-[0.55cqw] w-full overflow-hidden rounded-full" style={{ background: AGENT_THEME.soft }} role="progressbar" aria-valuenow={w} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${w}%`, background: AGENT_THEME.ink }} />
    </div>
  );
}

/* ============================ Поддержка ============================ */

/** Диалог поддержки: Intercom 24/52/24 — очередь, чат, контекст агента. */
function SupportDialogue() {
  const dialogs = [
    { name: 'Ольга Ковалёва', topic: 'Заказ №1842 · фото ткани', time: '18:09', unread: 0, active: true },
    { name: 'Игорь Морозов', topic: 'Доставка дивана', time: '17:52', unread: 2, active: false },
    { name: 'Марина Лебедева', topic: 'Возврат подушки', time: '16:31', unread: 1, active: false },
    { name: 'Пётр Соколов', topic: 'Гарантия на кресло', time: '15:04', unread: 0, active: false },
    { name: 'Анна Гусева', topic: 'Рассрочка на стол', time: 'вчера', unread: 0, active: false },
  ];
  return (
    <Screen>
      <div className="flex h-full min-h-0">
        <aside
          className="flex w-[24%] shrink-0 flex-col border-r px-[1.2cqw] py-[1.3cqw]"
          style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.soft }}
        >
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
            Диалоги
          </div>
          {dialogs.map(({ name, topic, time, unread, active }) => (
            <div
              key={name}
              className="mt-[0.9cqw] flex items-center gap-[0.7cqw] rounded-[0.5cqw] px-[0.55cqw] py-[0.5cqw]"
              style={active ? { background: AGENT_THEME.paper, boxShadow: AGENT_THEME.ring } : undefined}
            >
              <AgentAvatar name={name} size="1.9cqw" />
              <div className="min-w-0 flex-1">
                <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.1cqw', fontWeight: 500 }}>{name}</div>
                <div className="truncate" style={{ fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>{topic}</div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-[0.25cqw]">
                <span className="tabular-nums" style={{ fontFamily: MONO, fontSize: '0.85cqw', color: AGENT_THEME.slate }}>{time}</span>
                {unread > 0 ? (
                  <span className="flex h-[1.35cqw] min-w-[1.35cqw] items-center justify-center rounded-full px-[0.3cqw] text-[9px] font-semibold text-white" style={{ background: AGENT_THEME.ember }}>{unread}</span>
                ) : null}
              </div>
            </div>
          ))}
          <div className="mt-auto flex flex-col gap-[0.35cqw] border-t pt-[1cqw]" style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>
            <div className="flex items-center justify-between"><span>отвечено сегодня</span><span className="tabular-nums" style={{ color: AGENT_THEME.ink }}>148</span></div>
            <div className="flex items-center justify-between"><span>эскалировано</span><span className="tabular-nums" style={{ color: AGENT_THEME.ember }}>6</span></div>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <ChatThread
            header="Ольга Ковалёва"
            channel="WhatsApp"
            peer="Ольга Ковалёва"
            badge="решено"
            badgeVariant="success"
            messages={[
              ['user', 'Здравствуйте! Где мой заказ?'],
              ['agent', 'Заказ №1842 — «Диван Осло» — у грузчиков, сегодня до 18:00.'],
              ['user', 'А диван точно тёмно-зелёный?'],
              ['user', 'Фото ткани из чата — похоже на «мокко»?', true],
              ['agent', 'Да, это «мокко» из коллекции Vela. Паспорт ткани пришлю.'],
            ]}
            placeholder="Ответить клиенту…"
          />
        </div>
        <SupportContextPane />
      </div>
    </Screen>
  );
}

/** Правая колонка поддержки: уверенность, источники, эскалация. */
function SupportContextPane() {
  const sources: { icon: LucideIcon; label: string; hint: string }[] = [
    { icon: Package, label: '1С · заказ #1842', hint: 'Диван Осло · статус «у грузчиков»' },
    { icon: BookOpen, label: 'БЗ · паспорт ткани', hint: 'Vela «мокко» · обновлено 12.10' },
    { icon: Truck, label: 'СДЭК · трек', hint: 'сегодня до 18:00' },
  ];
  return (
    <aside
      className="flex w-[24%] shrink-0 flex-col gap-[1cqw] border-l px-[1.2cqw] py-[1.3cqw]"
      style={{ borderColor: AGENT_THEME.hairline }}
    >
      <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
        Контекст агента
      </div>
      <div>
        <div className="mb-[0.4cqw] flex items-center justify-between" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>
          <span>уверенность</span>
          <span className="tabular-nums" style={{ color: AGENT_THEME.ink }}>0.94</span>
        </div>
        <Progress value={94} />
      </div>
      <div className="flex flex-col gap-[0.7cqw]">
        {sources.map(({ icon: Icon, label, hint }) => (
          <div key={label} className="flex items-start gap-[0.6cqw]">
            <span className="mt-[0.1cqw] flex h-[1.8cqw] w-[1.8cqw] shrink-0 items-center justify-center rounded-[0.4cqw]" style={{ background: AGENT_THEME.soft }}>
              <Icon className="h-[1cqw] w-[1cqw]" style={{ color: AGENT_THEME.ink }} aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 500 }}>{label}</div>
              <div className="truncate" style={{ fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>{hint}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-auto flex flex-col gap-[0.6cqw]">
        <AgentButton>
          <Send className="h-[1cqw] w-[1cqw]" aria-hidden />
          Передать оператору
        </AgentButton>
        <div style={{ fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>ответ за 8 сек · источник 1С</div>
      </div>
    </aside>
  );
}

/** База знаний: сетка статей со статусами, счётчиками просмотров и документов. */
function SupportKnowledge() {
  const articles: {
    icon: LucideIcon;
    topic: string;
    title: string;
    views: string;
    updated: string;
    share: number;
    docs: number;
    /** false — статья устарела и ждёт ревью. */
    fresh: boolean;
  }[] = [
    { icon: Truck, topic: 'Доставка', title: 'Как отследить заказ', views: '12 480', updated: '3 дня назад', share: 96, docs: 14, fresh: true },
    { icon: Truck, topic: 'Доставка', title: 'Сроки доставки по регионам', views: '8 210', updated: 'вчера', share: 78, docs: 9, fresh: true },
    { icon: Wrench, topic: 'Сборка', title: 'Сборка и монтаж', views: '5 640', updated: '6 дней назад', share: 62, docs: 7, fresh: true },
    { icon: Shield, topic: 'Гарантия', title: 'Гарантия 2 года', views: '4 915', updated: '2 недели назад', share: 54, docs: 6, fresh: false },
    { icon: RotateCcw, topic: 'Возврат', title: 'Возврат за 14 дней', views: '3 302', updated: '5 дней назад', share: 41, docs: 5, fresh: true },
    { icon: BookOpen, topic: 'Ткани', title: 'Уход за тканью', views: '1 870', updated: 'неделю назад', share: 28, docs: 8, fresh: false },
    { icon: CreditCard, topic: 'Оплата', title: 'Оплата и рассрочка', views: '1 420', updated: '4 дня назад', share: 22, docs: 4, fresh: true },
    { icon: Ruler, topic: 'Сервис', title: 'Замер и монтаж на дому', views: '1 180', updated: '8 дней назад', share: 18, docs: 3, fresh: true },
    { icon: Ruler, topic: 'Сервис', title: 'Вызов замерщика', views: '640', updated: '11 дней назад', share: 11, docs: 2, fresh: false },
  ];
  return (
    <Screen>
      <ScreenHeader brand="Мебель-Дом" period="842 статьи" action="Новая статья" />
      {/* 9 статей в три ряда; сетка растянута на всю высоту кадра, как в каталоге. */}
      <div className="mt-[1.6cqw] grid h-[calc(100%-7cqw)] auto-rows-fr grid-cols-3 gap-[1.2cqw] px-[2cqw] pb-[2cqw]">
        {articles.map(({ icon: Icon, topic, title, views, updated, share, docs, fresh }) => (
          <AgentCard key={title} className="flex flex-col justify-between gap-[0.7cqw]">
            <div className="flex items-center justify-between gap-[0.6cqw]">
              <span
                className="flex min-w-0 items-center gap-[0.45cqw] rounded-full px-[0.75cqw] py-[0.25cqw]"
                style={{ background: AGENT_THEME.soft, color: AGENT_THEME.charcoal, fontFamily: MONO, fontSize: '0.95cqw' }}
              >
                <Icon className="h-[1.05cqw] w-[1.05cqw] shrink-0" strokeWidth={1.8} aria-hidden />
                <span className="truncate">{topic}</span>
              </span>
              <AgentBadge variant={fresh ? 'success' : 'warn'}>{fresh ? 'актуально' : 'ревью'}</AgentBadge>
            </div>
            <div style={{ fontFamily: SANS, fontSize: '1.25cqw', fontWeight: 600, lineHeight: 1.35 }}>{title}</div>
            <div className="flex items-center gap-[0.6cqw]" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>
              <span className="tabular-nums">{views} просм.</span>
              <span aria-hidden>·</span>
              <span className="tabular-nums">{docs} док.</span>
            </div>
            <div className="flex flex-col gap-[0.5cqw]">
              <div className="h-[0.5cqw] w-full rounded-full" style={{ background: AGENT_THEME.soft }}>
                <div className="h-full rounded-full" style={{ width: `${share}%`, background: AGENT_THEME.ink }} />
              </div>
              <div className="flex items-center justify-between gap-[0.6cqw]">
                <span className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>
                  {updated}
                </span>
                <span className="shrink-0 tabular-nums" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>
                  {share}%
                </span>
              </div>
            </div>
          </AgentCard>
        ))}
      </div>
    </Screen>
  );
}

/** Журнал диалогов: TerminalPanel + метрики качества. */
function SupportLogs() {
  const rows: TerminalRow[] = [
    { kind: 'cmd', time: '14:02', text: 'диалог #8841 · вопрос «где мой заказ»', meta: '0.94' },
    { kind: 'ok', time: '14:02', text: 'источник: 1С · заказ №1842 → «в пути»', meta: '200' },
    { kind: 'log', time: '14:03', text: 'доставка: зона Краснодар · сегодня до 18:00' },
    { kind: 'ok', time: '14:03', text: 'ответ отправлен · 8 сек', meta: 'ok' },
    { kind: 'log', time: '14:05', text: 'подбор ткани: букле vs велюр · ответ по базе знаний' },
    { kind: 'err', time: '14:06', text: 'скидка вне политики → оператору', meta: 'handoff' },
    { kind: 'ok', time: '14:07', text: 'ответ отправлен · 5 сек · оценка 5', meta: 'ok' },
    { kind: 'log', time: '14:08', text: 'опрос: «спасибо, всё понятно» · без оператора' },
  ];
  const recent = [
    { name: 'Ольга Ковалёва', duration: '8 мин', status: 'решён', ok: true },
    { name: 'Игорь Морозов', duration: '3 мин', status: 'решён', ok: true },
    { name: 'Марина Лебедева', duration: '14 мин', status: 'эскалирован', ok: false },
    { name: 'Пётр Соколов', duration: '2 мин', status: 'решён', ok: true },
    { name: 'Анна П.', duration: '2 мин', status: 'решён', ok: true },
    { name: 'Сергей М.', duration: '5 мин', status: 'эскалирован', ok: false },
    { name: 'Елена К.', duration: '1 мин', status: 'решён', ok: true },
    { name: 'Дмитрий В.', duration: '8 мин', status: 'решён', ok: true },
  ];
  return (
    <Screen>
      <ScreenHeader brand="Мебель-Дом" period="февраль 2026" action="Экспорт" />
      <div className="mt-[1.6cqw] grid h-[calc(100%-7cqw)] grid-cols-[1.5fr_1fr] gap-[1.4cqw] px-[2cqw] pb-[2cqw]">
        {/* Левая колонка: терминал на всю высоту + статистика логов без пустой области. */}
        <div className="flex h-full min-h-0 flex-col gap-[0.9cqw]">
          <TerminalPanel title="support-agent · prod" status="live" rows={rows} className="flex min-h-0 flex-1 flex-col justify-center" />
          <div
            className="flex shrink-0 items-center justify-between gap-[0.8cqw] rounded-[0.5cqw] px-[1cqw] py-[0.65cqw] tabular-nums"
            style={{ background: AGENT_THEME.soft, fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.charcoal }}
          >
            <span>Всего: 248 · Решено: 184 · Эскалировано: 52 · В работе: 12</span>
            <span style={{ color: AGENT_THEME.success }}>ошибки: 3 — исправлены</span>
          </div>
        </div>
        {/* Правая колонка: один мягкий блок без border — метрики и диалоги вместе. */}
        <div
          className="flex h-full min-h-0 flex-col gap-[0.8cqw] rounded-[0.6cqw] p-[1cqw]"
          style={{ background: AGENT_THEME.soft }}
        >
          <div className="grid shrink-0 grid-cols-2 gap-[0.8cqw]">
            <StatBlock label="Первый ответ" value="8 сек" delta="−82%" note="медиана за неделю" />
            <StatBlock label="Без оператора" value="74%" delta="+31 п.п." note="из всех диалогов" />
          </div>
          {/* Последние диалоги: аватар, длительность и статус — правый столбец без пустоты. */}
          <AgentCard className="flex h-full min-h-0 flex-1 flex-col gap-[0.35cqw] overflow-hidden">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
              Последние диалоги · 8
            </div>
            {recent.map(({ name, duration, status, ok }, i) => (
              <div
                key={name}
                className="flex items-center gap-[0.6cqw] py-[0.38cqw]"
                style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}
              >
                <AgentAvatar name={name} size="1.6cqw" />
                <span className="min-w-0 flex-1 truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', color: AGENT_THEME.charcoal }}>
                  {name}
                </span>
                <span className="flex shrink-0 items-center gap-[0.3cqw] tabular-nums" style={{ fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>
                  <Clock className="h-[0.85cqw] w-[0.85cqw]" aria-hidden />
                  {duration}
                </span>
                <AgentBadge variant={ok ? 'success' : 'warn'}>
                  {ok ? null : <AlertTriangle className="h-[0.85cqw] w-[0.85cqw]" aria-hidden />}
                  {status}
                </AgentBadge>
              </div>
            ))}
            <div
              className="mt-auto flex shrink-0 items-center justify-between gap-[0.6cqw] pt-[0.5cqw] tabular-nums"
              style={{ borderTop: `1px solid ${AGENT_THEME.hairline}`, fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}
            >
              <span>Открыть все диалоги</span>
              <span>Экспорт логов</span>
              <span>Настроить эскалацию</span>
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}

/**
 * Дашборд качества: метрики, недельный график, темы обращений и отзыв клиента.
 *
 * Три панели одной высоты: сетка тянет колонки (items-stretch), внутри — flex-col
 * и h-full, поэтому график, топ тем и отзыв заканчиваются на одной линии.
 * Экран живёт в рамке 16:10 и на 375px, все размеры — в cqw: пропорции одинаковы
 * на любой ширине, поэтому контент не «съезжает» и не режется.
 */
function SupportDashboard() {
  const topics: [string, string, number][] = [
    ['Статус заказа', '41%', 41],
    ['Доставка', '24%', 24],
    ['Возврат', '18%', 18],
    ['Наличие ткани', '9%', 9],
    ['Оплата', '6%', 6],
    ['Гарантия', '4%', 4],
    ['Монтаж', '2%', 2],
  ];
  const kpis = [
    { label: 'Первый ответ', value: '8 сек', change: '−82% · медиана за неделю' },
    { label: 'Оценка диалогов', value: '4,7', change: '2 480 отзывов · WhatsApp и сайт' },
    { label: 'Без оператора', value: '74%', change: '+31 п.п. · 184 из 248 диалогов' },
  ];
  return (
    <Screen>
      {/* Шапка фиксирована, панели делят остаток высоты кадра — без магической
          высоты и пустой полосы внизу. */}
      <div className="flex h-full flex-col">
        <ScreenHeader brand="Мебель-Дом" period="февраль 2026" />
        <div className="mt-[1.3cqw] flex min-h-0 flex-1 flex-col gap-[0.8cqw] px-[2cqw] pb-[1.5cqw]">
          {/* KPI одной высоты: значение фиксированной строкой, изменение — мелко под ним. */}
          <div className="grid shrink-0 grid-cols-3 gap-[1.2cqw]">
            {kpis.map(({ label, value, change }) => (
              <div key={label} className="rounded-[0.6cqw] border p-[0.9cqw]" style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.paper }}>
                <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
                  {label}
                </div>
                <div className="mt-[0.2cqw] h-[2.9cqw] leading-[2.9cqw] tabular-nums" style={{ fontFamily: SANS, fontSize: '2.6cqw', fontWeight: 600, color: AGENT_THEME.ink, letterSpacing: '-0.03em' }}>
                  {value}
                </div>
                <div className="mt-[0.2cqw] truncate tabular-nums" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
                  {change}
                </div>
              </div>
            ))}
          </div>
          {/* Панели: одна высота у всех колонок (items-stretch), карточки — h-full. */}
          <div className="grid min-h-0 flex-1 grid-cols-[1.3fr_0.95fr_1.1fr] items-stretch gap-[1cqw]">
            {/* График обращений на всю высоту колонки — без пустоты справа. */}
            <QualityChart />
            <AgentCard className="flex h-full min-h-0 flex-col gap-[0.55cqw] overflow-hidden">
              <div className="shrink-0" style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
                Топ тем · 7
              </div>
              {/* Строки тем делят остаток высоты карточки и центрируются в своей
                  полосе — hairline-разделитель остаётся у своей строки. */}
              <div className="flex min-h-0 flex-1 flex-col">
                {topics.map(([label, value, w], i) => (
                  <div key={label} className="flex flex-1 flex-col justify-center gap-[0.3cqw] py-[0.3cqw]" style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}>
                    <div className="flex items-center justify-between" style={{ fontSize: '1.1cqw' }}>
                      <span className="truncate" style={{ fontFamily: SANS, color: AGENT_THEME.charcoal }}>{label}</span>
                      <span className="shrink-0 tabular-nums" style={{ fontFamily: MONO, color: AGENT_THEME.ink, fontWeight: 500 }}>
                        {value}
                      </span>
                    </div>
                    <div className="h-[0.5cqw] w-full rounded-full" style={{ background: AGENT_THEME.soft }}>
                      <div className="h-full rounded-full" style={{ width: `${(w / 41) * 100}%`, background: AGENT_THEME.ink }} />
                    </div>
                  </div>
                ))}
              </div>
            </AgentCard>
            <div className="flex h-full min-h-0 flex-col gap-[0.7cqw]">
              <AgentCard className="flex min-h-0 flex-1 flex-col justify-between gap-[0.5cqw] overflow-hidden">
                {/* Оценка и звёзды — элемент доверия в шапке отзыва. */}
                <div className="flex shrink-0 items-center justify-between gap-[0.6cqw]">
                  <span style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
                    Отзыв клиента
                  </span>
                  <span className="flex shrink-0 items-center gap-[0.15cqw]" role="img" aria-label="Оценка 5 из 5">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star key={i} className="h-[0.95cqw] w-[0.95cqw]" style={{ color: AGENT_THEME.ink }} fill="currentColor" strokeWidth={0} aria-hidden />
                    ))}
                  </span>
                </div>
                {/* Текст отзыва: длинный, переносится по словам и не выходит за карточку. */}
                <p className="min-w-0 break-words text-pretty overflow-hidden" style={{ fontFamily: SANS, fontSize: '1.4cqw', lineHeight: 1.55, color: AGENT_THEME.charcoal }}>
                  «Заказала диван в WhatsApp — ответили за секунды и показали, где заказ. Оператор вообще не понадобился: фото ткани прислали сразу, доставку в Казань посчитали на месте. Спасибо, теперь только к вам.»
                </p>
                {/* Ответ агента: показывает, что диалог закрыт без человека. */}
                <div className="shrink-0 rounded-[0.4cqw] px-[0.8cqw] py-[0.6cqw]" style={{ background: AGENT_THEME.soft }}>
                  <div style={{ fontFamily: MONO, fontSize: '0.85cqw', letterSpacing: '0.06em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
                    Ответ агента · 12:41
                  </div>
                  <p className="mt-[0.25cqw] break-words" style={{ fontFamily: SANS, fontSize: '1.05cqw', lineHeight: 1.45, color: AGENT_THEME.ink }}>
                    Ольга, заказ №1842 у курьера — доставим сегодня до 18:00.
                  </p>
                </div>
                {/* Автор и канал: внизу, мелким шрифтом. */}
                <div className="flex shrink-0 items-center gap-[0.7cqw] border-t pt-[0.5cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
                  <AgentAvatar name="Ольга Ковалёва" size="1.9cqw" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 600, color: AGENT_THEME.ink }}>
                      Ольга Ковалёва, покупатель
                    </div>
                    <div className="truncate tabular-nums" style={{ fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>
                      WhatsApp · 12:40
                    </div>
                  </div>
                </div>
              </AgentCard>
              <div
                className="shrink-0 truncate rounded-[0.5cqw] px-[1cqw] py-[0.6cqw] tabular-nums"
                style={{ background: AGENT_THEME.soft, fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.charcoal }}
              >
                Обновлено 12:40 · 7 дней · 248 диалогов
              </div>
            </div>
          </div>
        </div>
      </div>
    </Screen>
  );
}



/* ============================ Продажи ============================ */

/** Сообщение чата: [кто говорит, текст, есть ли вложение]. */
type ChatMessage = ['user' | 'agent', string, boolean?];

/**
 * Чат внутри экрана кейса: шапка с собеседником и статусом «онлайн»,
 * лента с аватарами, временем и отметкой доставки, поле ввода.
 * Слева — человек (аватар с инициалами), справа — агент (иконка бота).
 */
function ChatThread({
  header,
  channel = 'WhatsApp',
  peer,
  headerAvatar = 'peer',
  badge,
  badgeVariant = 'solid',
  messages,
  placeholder,
}: {
  header: string;
  /** Канал переписки: WhatsApp, Telegram… — под именем в шапке. */
  channel?: string;
  /** Имя человека по туточную сторону: аватар в шапке и слева в ленте. */
  peer: string;
  /** Аватар шапки: собеседник или бот (чат «с сервисом»). */
  headerAvatar?: 'peer' | 'bot';
  badge: string;
  badgeVariant?: 'solid' | 'soft' | 'success' | 'warn';
  messages: ChatMessage[];
  placeholder: string;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-[2cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
        <div className="flex min-w-0 items-center gap-[0.9cqw]">
          <span className="relative shrink-0">
            {headerAvatar === 'bot' ? (
              <span className="flex h-[2.4cqw] w-[2.4cqw] items-center justify-center rounded-full" style={{ background: AGENT_THEME.soft }}>
                <MessageSquare className="h-[1.2cqw] w-[1.2cqw]" style={{ color: AGENT_THEME.ink }} aria-hidden />
              </span>
            ) : (
              <AgentAvatar name={peer} size="2.4cqw" />
            )}
            <span
              className="absolute -bottom-[0.1cqw] -right-[0.1cqw] h-[0.75cqw] w-[0.75cqw] rounded-full"
              style={{ background: AGENT_THEME.success, boxShadow: `0 0 0 1.5px ${AGENT_THEME.paper}` }}
              aria-hidden
            />
          </span>
          <div className="min-w-0">
            <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.3cqw', fontWeight: 600 }}>
              {header}
            </div>
            <div className="flex items-center gap-[0.4cqw]" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
              <Wifi className="h-[0.9cqw] w-[0.9cqw]" aria-hidden />
              {channel} · онлайн
            </div>
          </div>
        </div>
        <AgentBadge variant={badgeVariant}>{badge}</AgentBadge>
      </div>

      <div className="flex flex-1 flex-col justify-end gap-[0.9cqw] px-[2cqw] py-[1.3cqw]">
        {messages.map(([from, text, attach], i) => (
          <div key={i} className={`flex max-w-[72%] items-end gap-[0.8cqw] ${from === 'agent' ? 'self-end' : 'self-start'}`}>
            {from === 'user' ? (
              <div className="flex items-end gap-[0.8cqw]">
                <AgentAvatar name={peer} size="1.8cqw" />
                <div
                  className="rounded-[0.7cqw] rounded-tl-[0.35cqw] px-[1.2cqw] py-[0.8cqw]"
                  style={{ background: AGENT_THEME.soft, color: AGENT_THEME.ink, fontFamily: SANS, fontSize: '1.2cqw' }}
                >
                  {attach ? (
                    <span
                      className="mb-[0.4cqw] inline-flex items-center gap-[0.35cqw] rounded-[0.4cqw] bg-white px-[0.55cqw] py-[0.25cqw] text-[10px] font-semibold"
                      style={{ color: AGENT_THEME.ink, boxShadow: AGENT_THEME.ring }}
                    >
                      <Paperclip className="h-[0.7cqw] w-[0.7cqw]" aria-hidden />
                      фото
                    </span>
                  ) : null}
                  <div>{text}</div>
                  <div className="mt-[0.3cqw] text-right tabular-nums text-[10px]" style={{ fontFamily: MONO, color: AGENT_THEME.slate }}>
                    {formatTime(i)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-end gap-[0.8cqw]">
                <span className="flex h-[1.8cqw] w-[1.8cqw] shrink-0 items-center justify-center rounded-full" style={{ background: AGENT_THEME.ink }}>
                  <Bot className="h-[1cqw] w-[1cqw]" style={{ color: '#fff' }} aria-hidden />
                </span>
                <div
                  className="rounded-[0.7cqw] rounded-tr-[0.35cqw] px-[1.2cqw] py-[0.8cqw]"
                  style={{ background: AGENT_THEME.ink, color: '#FFFFFF', fontFamily: SANS, fontSize: '1.2cqw' }}
                >
                  <div className="flex items-end justify-between gap-[0.6cqw]">
                    <span className="min-w-0">{text}</span>
                    <span className="flex shrink-0 items-center gap-[0.2cqw] text-[10px] font-semibold" style={{ color: '#9CA0A6' }}>
                      <CheckCheck className="h-[0.6cqw] w-[0.6cqw]" aria-hidden />
                      <span className="sr-only">Доставлено</span>
                    </span>
                  </div>
                  <div className="mt-[0.3cqw] text-right tabular-nums text-[10px]" style={{ fontFamily: MONO, color: '#9CA0A6' }}>
                    {formatTime(i)}
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-[0.9cqw] border-t px-[2cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
        <span
          className="min-w-0 flex-1 truncate rounded-[0.5cqw] border px-[1cqw] py-[0.7cqw]"
          style={{ borderColor: AGENT_THEME.hairline, color: AGENT_THEME.slate, fontFamily: SANS, fontSize: '1.15cqw' }}
        >
          {placeholder}
        </span>
        <AgentButton>
          <Send className="h-[1.1cqw] w-[1.1cqw]" aria-hidden />
          Отправить
        </AgentButton>
      </div>
    </div>
  );
}

function formatTime(i: number): string {
  const times = ['18:04', '18:05', '18:06', '18:07', '18:08', '18:09'];
  return times[i] ?? '18:10';
}

/** Диалог с лидом слева, панель квалификации справа. */
function SalesDialogue() {
  const leads = [
    { name: 'Анна Ковалёва', co: 'Север-Трейд', icp: 92, active: true },
    { name: 'Павел Орлов', co: 'НордСофт', icp: 81, active: false },
    { name: 'Елена Ким', co: 'Вектор Плюс', icp: 74, active: false },
  ];
  return (
    <Screen>
      <div className="flex h-full min-h-0">
        <aside className="flex w-[24%] shrink-0 flex-col border-r px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.soft }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Очередь лидов</div>
          {leads.map(({ name, co, icp, active }) => (
            <div key={name} className="mt-[0.85cqw] rounded-[0.5cqw] px-[0.55cqw] py-[0.55cqw]" style={active ? { background: AGENT_THEME.paper, boxShadow: AGENT_THEME.ring } : undefined}>
              <div className="flex items-center gap-[0.55cqw]">
                <AgentAvatar name={name} size="1.8cqw" />
                <div className="min-w-0 flex-1">
                  <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 500 }}>{name}</div>
                  <div className="truncate" style={{ fontFamily: MONO, fontSize: '0.85cqw', color: AGENT_THEME.slate }}>{co}</div>
                </div>
                <AgentBadge variant={icp >= 90 ? 'success' : 'soft'}>ICP {icp}</AgentBadge>
              </div>
            </div>
          ))}
          <div className="mt-auto border-t pt-[0.9cqw]" style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>
            ответ за 40 сек · сайт
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <ChatThread
            header="Анна Ковалёва · Север-Трейд"
            channel="сайт"
            peer="Анна Ковалёва"
            headerAvatar="peer"
            badge="лид квалифицирован"
            badgeVariant="success"
            messages={[
              ['user', 'Интересует интеграция с нашей CRM.'],
              ['agent', 'Сколько человек в команде и какая CRM?'],
              ['user', '40 человек, работаем в Битрикс24.'],
              ['agent', 'По ICP подходите. Покажу демо: завтра в 15:00 удобно?'],
            ]}
            placeholder="Задать уточняющий вопрос…"
          />
        </div>
        <aside className="flex w-[24%] shrink-0 flex-col gap-[0.8cqw] border-l px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>ICP · Север-Трейд</div>
          <Progress value={92} />
          <Rows items={[['Компания', '40+ чел.'], ['CRM', 'Битрикс24'], ['Слот', 'завтра 15:00']]} />
          <div className="mt-auto"><AgentButton><CalendarDays className="h-[1cqw] w-[1cqw]" aria-hidden />Записать на демо</AgentButton></div>
        </aside>
      </div>
    </Screen>
  );
}

/** Воронка лидов: этапы с конверсией — горизонтальные ступени. */
function SalesFunnel() {
  const stages: { label: string; value: string; conv?: string }[] = [
    { label: 'Заявка', value: '412' },
    { label: 'Ответ агента', value: '398', conv: '97%' },
    { label: 'Квалификация', value: '174', conv: '44%' },
    { label: 'Демо', value: '96', conv: '55%' },
  ];
  const dialogs: [string, string, string][] = [
    ['Север-Трейд', 'ICP 92', 'демо 15:00'],
    ['НордСофт', 'ICP 81', 'квалификация'],
    ['Вектор Плюс', 'ICP 74', 'ответ агента'],
  ];
  return (
    <Screen>
      <ScreenHeader brand="LeadBot" period="последние 30 дней" action="amoCRM" />
      <div className="mt-[1.4cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.2cqw] px-[2cqw] pb-[2cqw]">
        <AgentCard className="flex min-h-0 flex-1 flex-col justify-between gap-[1.2cqw]">
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Путь лида до демо</div>
          <div className="flex items-stretch gap-[0.6cqw]">
            {stages.map((s, i) => (
              <div key={s.label} className="flex min-w-0 flex-1 items-stretch gap-[0.6cqw]">
                {s.conv ? (
                  <div className="flex w-[3.6cqw] shrink-0 flex-col items-center justify-center" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>
                    <span>→</span>
                    <span className="tabular-nums">{s.conv}</span>
                  </div>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col justify-between rounded-[0.6cqw] px-[1cqw] py-[1cqw]" style={{ background: i === stages.length - 1 ? AGENT_THEME.ink : AGENT_THEME.soft, color: i === stages.length - 1 ? '#fff' : AGENT_THEME.ink }}>
                  <span style={{ fontFamily: SANS, fontSize: '1.1cqw' }}>{s.label}</span>
                  <span className="tabular-nums" style={{ fontFamily: MONO, fontSize: '2cqw', fontWeight: 600 }}>{s.value}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between border-t pt-[1cqw]" style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>
            <span>заявок за период</span>
            <span className="tabular-nums">412 → 96 демо · срез 30 дней</span>
          </div>
        </AgentCard>
        <div className="grid grid-cols-3 gap-[1cqw]">
          <StatBlock label="Конверсия в демо" value="23%" delta="+9 п.п." />
          <StatBlock label="До ответа" value="40 сек" delta="−94%" />
          <StatBlock label="Цикл сделки" value="11 дней" delta="−6 дней" />
        </div>
        <AgentCard className="flex shrink-0 items-center gap-[1.2cqw] p-[1cqw]">
          {dialogs.map(([co, icp, step], i) => (
            <div key={co} className="flex min-w-0 flex-1 items-center gap-[0.6cqw]" style={i > 0 ? { borderLeft: `1px solid ${AGENT_THEME.hairline}`, paddingLeft: '1.2cqw' } : undefined}>
              <AgentAvatar name={co} size="1.8cqw" />
              <div className="min-w-0">
                <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.1cqw', fontWeight: 500 }}>{co}</div>
                <div className="truncate" style={{ fontFamily: MONO, fontSize: '0.9cqw', color: AGENT_THEME.slate }}>{icp} · {step}</div>
              </div>
            </div>
          ))}
        </AgentCard>
      </div>
    </Screen>
  );
}

/** Запись на демо: карточка встречи + слоты календаря. */
function SalesBooking() {
  const slots = ['14:00', '15:00', '16:00', '17:00', '18:00'];
  const week: { day: string; date: string; busy: boolean; note: string }[] = [
    { day: 'Пн', date: '16', busy: false, note: '3 слота' },
    { day: 'Вт', date: '17', busy: true, note: 'занято' },
    { day: 'Ср', date: '18', busy: false, note: 'демо 15:00' },
    { day: 'Чт', date: '19', busy: true, note: 'занято' },
    { day: 'Пт', date: '20', busy: true, note: 'занято' },
  ];
  return (
    <Screen>
      <ScreenHeader brand="LeadBot" period="Google Calendar" action="Создать встречу" />
      <div className="mt-[1.4cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1cqw] px-[2cqw] pb-[2cqw]">
        <div className="grid grid-cols-5 gap-[0.7cqw]">
          {week.map((d) => (
            <div key={d.day} className="rounded-[0.55cqw] border px-[0.7cqw] py-[0.7cqw]" style={{ borderColor: d.note.includes('демо') ? AGENT_THEME.ink : AGENT_THEME.hairline, background: d.busy ? AGENT_THEME.soft : AGENT_THEME.paper }}>
              <div className="flex items-center justify-between">
                <span style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 600 }}>{d.day}</span>
                <span className="tabular-nums" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>{d.date}</span>
              </div>
              <div className="mt-[0.35cqw]" style={{ fontFamily: MONO, fontSize: '0.9cqw', color: d.busy ? AGENT_THEME.ember : AGENT_THEME.success }}>{d.note}</div>
            </div>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-[1.2cqw]">
          <AgentCard className="flex min-h-0 flex-col gap-[0.8cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Встреча</div>
            <Rows items={[['Лида', 'Анна Ковалёва'], ['Компания', 'Север-Трейд'], ['Слот', 'Ср 18, 15:00 MSK'], ['Участники', '3 со стороны клиента'], ['Интеграция', 'Битрикс24']]} />
            <div className="mt-auto"><AgentButton className="self-start"><Send className="h-[1.1cqw] w-[1.1cqw]" aria-hidden />Отправить приглашение</AgentButton></div>
          </AgentCard>
          <AgentCard className="flex min-h-0 flex-col gap-[0.7cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Свободные слоты · Ср</div>
            <div className="flex min-h-0 flex-1 flex-col gap-[0.45cqw]">
              {slots.map((slot) => {
                const active = slot === '15:00';
                return (
                  <div key={slot} className="flex flex-1 items-center justify-between rounded-[0.5cqw] border px-[1cqw]" style={active ? { borderColor: AGENT_THEME.ink, background: AGENT_THEME.ink, color: '#fff' } : { borderColor: AGENT_THEME.hairline }}>
                    <span className="tabular-nums" style={{ fontFamily: MONO, fontSize: '1.15cqw', fontWeight: 500 }}>{slot}</span>
                    {active ? <AgentBadge variant="solid">выбран</AgentBadge> : <span style={{ fontFamily: SANS, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>свободен</span>}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
              <span>слоты в MSK</span>
              <span>30 мин · Zoom</span>
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}

/** Дашборд продаж: метрики, источники лидов, вклад агента. */
function SalesDashboard() {
  return (
    <Screen>
      <ScreenHeader brand="LeadBot" period="февраль 2026" />
      <div className="mt-[1.4cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1cqw] px-[2cqw] pb-[2cqw]">
        <div className="grid grid-cols-4 gap-[0.9cqw]">
          <StatBlock label="Лиды" value="412" delta="+34%" />
          <StatBlock label="Демо" value="96" delta="×3" />
          <StatBlock label="Конверсия" value="23%" delta="+9 п.п." />
          <StatBlock label="Время SDR" value="−40%" note="сэкономлено" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr] gap-[0.9cqw]">
          <Bars
            title="Источники лидов"
            items={[
              ['Сайт', '52%', 52],
              ['Telegram', '28%', 28],
              ['Вебинар', '14%', 14],
              ['Партнёры', '6%', 6],
            ]}
          />
          <AgentCard className="flex min-h-0 flex-col justify-between gap-[0.6cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Топ-сделка месяца</div>
            <div className="flex items-center gap-[0.8cqw]">
              <AgentAvatar name="Север-Трейд" size="2.4cqw" />
              <div>
                <div style={{ fontFamily: SANS, fontSize: '1.2cqw', fontWeight: 600 }}>Север-Трейд</div>
                <div style={{ fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>сделка 480 000 ₽ · годовой план</div>
              </div>
            </div>
            <Progress value={70} />
            <div className="flex flex-wrap gap-[0.5cqw]">
              <AgentBadge variant="success">демо проведено</AgentBadge>
              <AgentBadge variant="soft">цикл 11 дней</AgentBadge>
            </div>
            <div className="flex items-center justify-between gap-[0.6cqw] border-t pt-[1cqw]" style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
              <span>источник: сайт</span>
              <span>менеджер Ирина</span>
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}


/* ============================ Контент ============================ */

/** Задание агенту: очередь SKU, карточка на проверке, экспорт на WB. */
function ContentTask() {
  const queue: { sku: string; status: string; active: boolean }[] = [
    { sku: 'Лофт', status: 'на проверке', active: true },
    { sku: 'Кашемир', status: 'готово', active: false },
    { sku: 'Подушка 70×70', status: 'черновик', active: false },
    { sku: 'Наволочки', status: 'готово', active: false },
    { sku: 'Одеяло Зима', status: 'готово', active: false },
    { sku: 'Плед детский', status: 'готово', active: false },
    { sku: 'Простыня', status: 'черновик', active: false },
    { sku: 'Чехол', status: 'очередь', active: false },
    { sku: 'Покрывало', status: 'очередь', active: false },
  ];
  return (
    <Screen>
      <div className="flex h-full min-h-0">
        <aside className="flex w-[26%] shrink-0 flex-col border-r px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.soft }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Очередь · 9 SKU</div>
          {queue.map(({ sku, status, active }) => (
            <div key={sku} className="mt-[0.55cqw] flex items-center justify-between rounded-[0.45cqw] px-[0.5cqw] py-[0.4cqw]" style={active ? { background: AGENT_THEME.paper, boxShadow: AGENT_THEME.ring } : undefined}>
              <span className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 500 }}>{sku}</span>
              <AgentBadge variant={status === 'готово' ? 'success' : 'soft'}>{status}</AgentBadge>
            </div>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col px-[1.4cqw] py-[1.2cqw]">
          <div className="mb-[0.8cqw] flex items-center justify-between">
            <div>
              <div style={{ fontFamily: SANS, fontSize: '1.3cqw', fontWeight: 600 }}>Бельё «Лофт»</div>
              <div style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>ТЗ: 100% хлопок · 5 слайдов</div>
            </div>
            <AgentBadge variant="soft">на проверке</AgentBadge>
          </div>
          <div className="mb-[0.8cqw] flex gap-[0.5cqw]">
            {[1, 2, 3, 4, 5].map((s) => (
              <div key={s} className="flex h-[6cqw] flex-1 items-center justify-center rounded-[0.45cqw]" style={{ background: AGENT_THEME.soft }}>
                <ImageIcon className="h-[1.4cqw] w-[1.4cqw]" style={{ color: AGENT_THEME.ink }} aria-hidden />
              </div>
            ))}
          </div>
          <p className="min-h-0 flex-1" style={{ fontFamily: SANS, fontSize: '1.15cqw', color: AGENT_THEME.charcoal, lineHeight: 1.5 }}>
            Постельное «Лофт»: сатин 100% хлопок, плотность 140 г/м². Размеры 1,5 / 2 / евро. Уход — стирка 40°.
          </p>
        </div>
        <aside className="flex w-[22%] shrink-0 flex-col gap-[0.8cqw] border-l px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Партия</div>
          <div className="mb-[0.3cqw] flex items-center justify-between" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>
            <span>готово</span>
            <span className="tabular-nums" style={{ color: AGENT_THEME.ink }}>5 / 9</span>
          </div>
          <Progress value={56} />
          <Rows items={[['Тон', 'нейтральный'], ['Источник', 'ТЗ бренда'], ['Канал', 'Telegram']]} />
          <div className="mt-auto"><AgentButton><Download className="h-[1cqw] w-[1cqw]" aria-hidden />Экспорт на WB</AgentButton></div>
        </aside>
      </div>
    </Screen>
  );
}

/** Партия карточек в работе: сетка товаров со статусами. */
function ContentBatch() {
  const cards: [string, string, string][] = [
    ['Бельё «Лофт»', '5 слайдов', 'готово'],
    ['Плед «Кашемир»', '5 слайдов', 'черновик'],
    ['Подушка 70×70', '4 слайда', 'на проверке'],
    ['Наволочки (набор)', '5 слайдов', 'готово'],
    ['Одеяло «Зима»', '5 слайдов', 'черновик'],
    ['Плед детский', '4 слайда', 'готово'],
    ['Простыня сатин', '5 слайдов', 'готово'],
    ['Чехол на диван', '4 слайда', 'черновик'],
    ['Покрывало «Лён»', '5 слайдов', 'на проверке'],
  ];
  return (
    <Screen>
      <ScreenHeader brand="ContentBot" period="партия из 20 SKU" action="Экспорт на WB" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.3cqw] px-[2cqw] pb-[2cqw]">
        <div className="flex items-center gap-[0.8cqw]">
          <AgentBadge variant="success">готово · 12</AgentBadge>
          <AgentBadge variant="soft">черновик · 5</AgentBadge>
          <AgentBadge variant="soft">на проверке · 3</AgentBadge>
        </div>
        {/* Карточки делят остаток высоты: две строки по три SKU. */}
        <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-3 gap-[1.2cqw]">
          {cards.map(([title, slides, status]) => (
            <AgentCard key={title} className="flex flex-col justify-between gap-[0.7cqw]">
              <div className="flex items-center gap-[0.45cqw]">
                <ImageIcon className="h-[1cqw] w-[1cqw] shrink-0" style={{ color: AGENT_THEME.ink }} aria-hidden />
                <div className="min-w-0 truncate" style={{ fontFamily: SANS, fontSize: '1.15cqw', fontWeight: 600 }}>{title}</div>
              </div>
              <div className="flex items-center gap-[0.5cqw]">
                {[1, 2, 3, 4, 5].map((s) => (
                  <div
                    key={s}
                    style={{ background: s <= Number(slides[0]) ? AGENT_THEME.ink : AGENT_THEME.hairline, height: '0.5cqw', flex: 1, borderRadius: '0.2cqw' }}
                  />
                ))}
              </div>
              <div className="flex flex-col gap-[0.3cqw]" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
                <span>состав и размеры заполнены</span>
                <span>акцент: 100% хлопок</span>
                <span>уход: стирка 40°</span>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>{slides}</span>
                {status === 'готово' ? <AgentBadge variant="success">готово</AgentBadge> : <AgentBadge variant="soft">{status}</AgentBadge>}
              </div>
            </AgentCard>
          ))}
        </div>
      </div>
    </Screen>
  );
}

/** Контент-план недели: публикации по дням. */
function ContentPlan() {
  const plan: [string, string, string, string, boolean][] = [
    ['Пн', '10:00', 'Карточка SKU-4821', 'WB', true],
    ['Пн', '15:30', 'Пост «Как выбрать бельё»', 'Блог', true],
    ['Ср', '10:00', 'Карточка SKU-4018', 'WB', true],
    ['Ср', '12:30', 'Сторис: обзор коллекции', 'Instagram', false],
    ['Чт', '11:00', 'Пост «5 правил ухода»', 'Блог', false],
    ['Пт', '10:00', 'Карточка SKU-3390', 'WB', true],
    ['Пт', '16:00', 'Подборка «Лофт»', 'Ozon', false],
    ['Сб', '09:00', 'Ревизия заголовков', 'WB', false],
    ['Сб', '13:00', 'Рассылка по базе', 'E-mail', false],
  ];
  return (
    <Screen>
      <ScreenHeader brand="ContentBot" period="12–18 февраля" action="Публиковать" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.2cqw] px-[2cqw] pb-[2cqw]">
        <div className="flex items-center gap-[0.8cqw]">
          <AgentBadge variant="success">готово · 4</AgentBadge>
          <AgentBadge variant="soft">черновик · 5</AgentBadge>
          <AgentBadge variant="soft">площадок · 4</AgentBadge>
        </div>
        {/* Таблица плана растянута на остаток высоты: строки делят её поровну. */}
        <AgentCard className="flex min-h-0 flex-1 flex-col p-[1.2cqw]">
          {plan.map(([day, time, title, channel, ready], i) => (
            <div
              key={`${day}-${time}`}
              className="flex flex-1 items-center gap-[1cqw]"
              style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}
            >
              <span className="w-[3.4cqw] shrink-0" style={{ fontFamily: SANS, fontSize: '1.15cqw', fontWeight: 600 }}>
                {day}
              </span>
              <span className="w-[4.4cqw] shrink-0 tabular-nums" style={{ fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>
                {time}
              </span>
              <span className="min-w-0 flex-1 truncate" style={{ fontFamily: SANS, fontSize: '1.15cqw', color: AGENT_THEME.ink }}>
                {title}
              </span>
              <span className="flex w-[7.2cqw] shrink-0 items-center gap-[0.35cqw]" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
                {channel === 'WB' ? <Package className="h-[0.95cqw] w-[0.95cqw]" aria-hidden /> : channel === 'Instagram' ? <ImageIcon className="h-[0.95cqw] w-[0.95cqw]" aria-hidden /> : channel === 'Блог' ? <BookOpen className="h-[0.95cqw] w-[0.95cqw]" aria-hidden /> : channel === 'E-mail' ? <Mail className="h-[0.95cqw] w-[0.95cqw]" aria-hidden /> : <Globe className="h-[0.95cqw] w-[0.95cqw]" aria-hidden />}
                {channel === 'WB' ? 'WB' : channel === 'Instagram' ? 'IG' : channel}
              </span>
              {ready ? <AgentBadge variant="success">готово</AgentBadge> : <AgentBadge variant="soft">черновик</AgentBadge>}
            </div>
          ))}
        </AgentCard>
      </div>
    </Screen>
  );
}

/** Метрики контента: CTR, охваты и топ карточек — плотная сетка на весь кадр. */
function ContentMetrics() {
  const top: [string, string, string][] = [
    ['Постельное «Лофт»', '4,8%', '+1,2'],
    ['Наволочки набор', '4,1%', '+0,9'],
    ['Одеяло «Зима»', '3,7%', '+0,6'],
    ['Плед детский', '3,2%', '+0,4'],
    ['Подушка ортопед', '2,9%', '+0,3'],
  ];
  return (
    <Screen>
      <ScreenHeader brand="ContentBot" period="февраль 2026" />
      <div className="mt-[1.2cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1cqw] px-[2cqw] pb-[1.6cqw]">
        <div className="grid grid-cols-4 gap-[0.9cqw]">
          <StatBlock label="CTR карточек" value="+18%" delta="▲" />
          <StatBlock label="Просмотры" value="2,4 млн" note="за месяц" />
          <StatBlock label="Конверсия" value="6,1%" delta="+1,4 п.п." />
          <StatBlock label="Возвраты" value="−2 п.п." note="точнее состав" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1.05fr] gap-[1cqw]">
          <Bars
            title="На что смотрят"
            items={[
              ['Заголовок', '46%', 46],
              ['Слайд 2', '24%', 24],
              ['Состав', '19%', 19],
              ['Размер', '11%', 11],
            ]}
          />
          <AgentCard className="flex min-h-0 flex-col gap-[0.5cqw] p-[1.2cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
              Топ карточек по CTR
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              {top.map(([title, ctr, delta], i) => (
                <div
                  key={title}
                  className="flex flex-1 items-center gap-[0.8cqw]"
                  style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}
                >
                  <span className="w-[1.6cqw] shrink-0 tabular-nums" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate" style={{ fontFamily: SANS, fontSize: '1.15cqw', fontWeight: 600, color: AGENT_THEME.ink }}>
                    {title}
                  </span>
                  <span className="shrink-0 tabular-nums" style={{ fontFamily: MONO, fontSize: '1.15cqw', fontWeight: 600, color: AGENT_THEME.ink }}>
                    {ctr}
                  </span>
                  <span className="w-[4.2cqw] shrink-0 text-right tabular-nums" style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.success }}>
                    {delta}
                  </span>
                </div>
              ))}
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}


/* ============================ Аналитика ============================ */

/** Вопрос к данным словами: чат + панель источников. */
function AnalystAsk() {
  const queries: { q: string; icon: LucideIcon; active: boolean }[] = [
    { q: 'Почему упали продажи SKU-4821?', icon: TrendingDown, active: true },
    { q: 'Выручка за неделю по каналам', icon: BarChart3, active: false },
    { q: 'Какие SKU в минусе', icon: Search, active: false },
    { q: 'ДРР по пяти кабинетам', icon: FileText, active: false },
  ];
  const days = [42, 48, 39, 55, 61, 58, 70];
  return (
    <Screen>
      <div className="flex h-full min-h-0">
        <aside className="flex w-[26%] shrink-0 flex-col border-r px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.soft }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Запросы</div>
          {queries.map(({ q, icon: Icon, active }) => (
            <div key={q} className="mt-[0.7cqw] flex items-start gap-[0.5cqw] rounded-[0.45cqw] px-[0.5cqw] py-[0.5cqw]" style={active ? { background: AGENT_THEME.paper, boxShadow: AGENT_THEME.ring } : undefined}>
              <Icon className="mt-[0.15cqw] h-[1cqw] w-[1cqw] shrink-0" style={{ color: AGENT_THEME.ink }} aria-hidden />
              <span style={{ fontFamily: SANS, fontSize: '1.05cqw', lineHeight: 1.3 }}>{q}</span>
            </div>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col px-[1.4cqw] py-[1.2cqw]">
          <div className="mb-[0.8cqw] flex items-center justify-between">
            <div style={{ fontFamily: SANS, fontSize: '1.25cqw', fontWeight: 600 }}>Почему упали продажи SKU-4821?</div>
            <AgentBadge variant="soft">ответ по данным</AgentBadge>
          </div>
          <div className="mb-[0.9cqw] grid grid-cols-3 gap-[0.7cqw]">
            <StatBlock label="Выручка" value="4,1 млн" delta="+9%" />
            <StatBlock label="ДРР" value="14%" delta="+6 п.п." />
            <StatBlock label="ROI крем" value="2,1" note="возобновить" />
          </div>
          <div className="flex min-h-0 flex-1 items-end gap-[0.5cqw] rounded-[0.5cqw] px-[0.8cqw] py-[0.8cqw]" style={{ background: AGENT_THEME.soft }}>
            {days.map((h, i) => (
              <div key={i} className="flex flex-1 flex-col items-center justify-end gap-[0.3cqw]" style={{ height: '100%' }}>
                <div className="w-full rounded-[0.25cqw]" style={{ height: `${h}%`, background: AGENT_THEME.ink }} />
                <span style={{ fontFamily: MONO, fontSize: '0.8cqw', color: AGENT_THEME.slate }}>{['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i]}</span>
              </div>
            ))}
          </div>
          <p className="mt-[0.8cqw]" style={{ fontFamily: SANS, fontSize: '1.1cqw', color: AGENT_THEME.charcoal, lineHeight: 1.45 }}>
            Реклама стояла 4 дня: ДРР выросла до 14%. Первым возобновить «Крем SPF» — ROI 2,1.
          </p>
        </div>
        <aside className="flex w-[22%] shrink-0 flex-col gap-[0.8cqw] border-l px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Источники</div>
          <Rows items={[['WB API', 'кабинет 1'], ['Ozon API', 'кабинет 2'], ['Период', '12–16 фев'], ['Кампаний', '5']]} />
          <div className="mt-auto"><AgentButton><Download className="h-[1cqw] w-[1cqw]" aria-hidden />Скачать отчёт</AgentButton></div>
        </aside>
      </div>
    </Screen>
  );
}

/** Утренняя сводка продаж: 4 метрики + 7 каналов. */
function AnalystSummary() {
  return (
    <Screen>
      <ScreenHeader brand="Analyst" period="февраль 2026" action="Telegram" />
      <div className="mt-[1.2cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1cqw] px-[2cqw] pb-[2cqw]">
        <div className="grid grid-cols-4 gap-[1.1cqw]">
          <StatBlock label="Выручка" value="4,1 млн ₽" delta="+9%" />
          <StatBlock label="Заказы" value="8 240" delta="+6%" />
          <StatBlock label="Ср. чек" value="498 ₽" note="по всем кабинетам" />
          <StatBlock label="Возвраты" value="3,2%" delta="−0,8 п.п." />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr] gap-[1.4cqw]">
          <Bars
            title="Доля каналов"
            items={[
              ['Органика', '38%', 38],
              ['Реклама', '34%', 34],
              ['Внешний трафик', '18%', 18],
              ['Скидки', '10%', 10],
              ['Прямые заходы', '6%', 6],
              ['Email', '3%', 3],
              ['Партнёры', '1%', 1],
            ]}
          />
          <AgentCard className="flex h-full min-h-0 flex-col justify-between gap-[0.8cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
              Ответ агента · «почему упали продажи?»
            </div>
            <p style={{ fontFamily: SANS, fontSize: '1.2cqw', color: AGENT_THEME.charcoal, lineHeight: 1.55 }}>
              Реклама SKU-4821 стояла 4 дня без корректировки — ДРР выросла с 8% до 14%. Органика держится, платный трафик теряется.
            </p>
            <p style={{ fontFamily: SANS, fontSize: '1.2cqw', color: AGENT_THEME.charcoal, lineHeight: 1.55 }}>
              Рекомендация: снизить ставку на 20% или обновить креатив. Проверить конверсию в корзину за 12–16 фев.
            </p>
            <div className="flex flex-wrap gap-[0.8cqw]">
              <AgentBadge variant="success">ДРР 14%</AgentBadge>
              <AgentBadge variant="soft">источник: WB API</AgentBadge>
            </div>
            <div
              className="mt-auto flex items-center justify-between gap-[0.6cqw] border-t pt-[1cqw]"
              style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}
            >
              <span>период 12–16 фев</span>
              <span className="tabular-nums">5 кабинетов · 7 каналов · 07:15</span>
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}

/** SKU под вниманием: сетка убыточных и растущих позиций. */
function AnalystSku() {
  const sku: [string, string, boolean, number, string, string][] = [
    ['SKU 4821 Крем', '−4,2%', true, 84, '1 240 шт', 'ДРР 14%'],
    ['SKU 4018 Коврик', '+1,8%', false, 36, '860 шт', 'органика'],
    ['SKU 3390 Лампа', '−0,6%', true, 12, '410 шт', 'возвраты 9%'],
    ['SKU 2214 Подушка', '+2,4%', false, 48, '1 105 шт', 'рост органики'],
    ['SKU 1102 Плед', '+0,9%', false, 18, '520 шт', 'стабильно'],
    ['SKU 0911 Кружка', '−0,3%', true, 6, '300 шт', 'цена выше рынка'],
  ];
  return (
    <Screen>
      <ScreenHeader brand="Analyst" period="февраль 2026" action="Выгрузить" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.3cqw] px-[2cqw] pb-[2cqw]">
        <div className="flex items-center gap-[0.8cqw]">
          <AgentBadge variant="warn">падение · −4,2%</AgentBadge>
          <AgentBadge variant="success">рост · +2,4%</AgentBadge>
          <AgentBadge variant="soft">реклама · ДРР 14%</AgentBadge>
        </div>
        {/* Карточки SKU делят остаток высоты: три строки по две позиции. */}
        <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-[1.2cqw]">
          {sku.map(([title, delta, down, w, sales, reason]) => (
            /* Три строки на всю высоту карточки: подпись → полоса → метрики,
               чтобы не было пустоты и наложений в узких колонках. */
            <AgentCard key={title} className="flex min-h-0 flex-col justify-between">
              <div className="flex items-center justify-between gap-[0.8cqw]">
                <div className="flex min-w-0 items-center gap-[0.6cqw]">
                  <span className="min-w-0 truncate" style={{ fontFamily: SANS, fontSize: '1.2cqw', fontWeight: 600 }}>{title}</span>
                  <AgentBadge variant={down ? 'soft' : 'success'}>{down ? 'падение' : 'рост'}</AgentBadge>
                </div>
                <span
                  className="shrink-0 tabular-nums"
                  style={{ fontFamily: MONO, fontSize: '1.4cqw', fontWeight: 600, color: down ? AGENT_THEME.ember : AGENT_THEME.success }}
                >
                  {delta}
                </span>
              </div>
              {/* Полоса маржи на всю ширину карточки — одинакова у всех шести. */}
              <div className="h-[0.9cqw] w-full rounded-[0.4cqw]" style={{ background: AGENT_THEME.soft }}>
                <div className="h-full rounded-[0.4cqw]" style={{ width: `${w}%`, background: down ? AGENT_THEME.ember : AGENT_THEME.success }} />
              </div>
              <div
                className="flex items-center justify-between gap-[0.6cqw]"
                style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}
              >
                <span className="shrink-0">маржа за месяц</span>
                <span className="min-w-0 truncate tabular-nums">{sales} · {reason}</span>
              </div>
            </AgentCard>
          ))}
        </div>
      </div>
    </Screen>
  );
}

/** Воронка карточки: показы → клики → корзина → заказ. */
function AnalystFunnel() {
  const stages: [string, string, number][] = [
    ['Показы', '1,2 млн', 1200],
    ['Клики', '48 900', 49],
    ['В корзину', '6 480', 6.5],
    ['Заказ', '4 110', 4.1],
  ];
  return (
    <Screen>
      <ScreenHeader brand="Analyst" period="SKU-4821" action="Выгрузить" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[0.8cqw] px-[2cqw] pb-[2cqw]">
        {/* Одна карточка на всю высоту экрана (как «SKU под вниманием» слева):
            воронка тянется на остаток (flex-1), метрики лежат вплотную внизу —
            пустот между блоками нет. */}
        <AgentCard className="flex h-full min-h-0 flex-col gap-[1cqw]">
          <div className="shrink-0" style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
            Воронка карточки
          </div>
          {/* Плашки сужаются к низу (75 → 60 → 45 → 30%): сразу видно, где теряются заказы. */}
          <div className="flex min-h-0 flex-1 flex-col gap-[0.9cqw]">
            {stages.map(([label, value], i) => (
              <div key={label} className="flex min-w-0 flex-1 items-center gap-[2.5cqw]">
                <span className="w-[8cqw] shrink-0" style={{ fontFamily: SANS, fontSize: '1.2cqw', color: AGENT_THEME.charcoal }}>
                  {label}
                </span>
                <div className="flex min-w-0 flex-1 items-center gap-[1.5cqw]">
                  <div className="h-[3.2cqw] shrink-0 rounded-[0.4cqw]" style={{ background: AGENT_THEME.ink, width: `${[75, 60, 45, 30][i]}%` }} />
                  {/* Значение — в своей колонке справа от плашки: один столбец на все этапы. */}
                  <span
                    className="w-[7cqw] shrink-0 text-right tabular-nums"
                    style={{ fontFamily: MONO, fontSize: '1.05cqw', fontWeight: 500, color: AGENT_THEME.ink }}
                  >
                    {value}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div
            className="flex shrink-0 items-center justify-between gap-[0.6cqw] border-t pt-[1.1cqw]"
            style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}
          >
            <span>конверсия показ → заказ</span>
            <span className="tabular-nums">0,34% · цель 0,40%</span>
          </div>
          {/* Метрики одним блоком без border — вплотную к воронке, внизу карточки. */}
          <div className="shrink-0 rounded-[0.6cqw] p-[1cqw]" style={{ background: AGENT_THEME.soft }}>
            <div className="grid grid-cols-3 gap-[0.9cqw]">
              <StatBlock label="CTR" value="4,1%" delta="+0,6 п.п." />
              <StatBlock label="CR корзины" value="13,2%" note="клик → корзина" />
              <StatBlock label="Выкуп" value="63%" note="−4 п.п. к январю" />
            </div>
          </div>
        </AgentCard>
      </div>
    </Screen>
  );
}

/* ============================ Разведка ============================ */

/** Утренний бриф: диалог + панель источника. */
function ResearchBrief() {
  const sites: { host: string; status: string; ok: boolean }[] = [
    { host: 'liga.ru', status: 'готово · 06:02', ok: true },
    { host: 'stolica.ru', status: 'готово · 06:01', ok: true },
    { host: 'olmebel.ru', status: 'сканируется', ok: false },
    { host: 'tb-market.ru', status: 'готово · 06:03', ok: true },
  ];
  const changes: [string, string][] = [
    ['Лига Мебели', 'Цены на диваны +8%, появилась рассрочка 0-0-12.'],
    ['Столица', 'Новый раздел «Распродажа склада»: 40 позиций.'],
    ['Олмебель', 'Скидка −8% на линейку «Лофт».'],
  ];
  return (
    <Screen>
      <div className="flex h-full min-h-0">
        <aside className="flex w-[26%] shrink-0 flex-col border-r px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline, background: AGENT_THEME.soft }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Сайты · обход</div>
          {sites.map(({ host, status, ok }) => (
            <div key={host} className="mt-[0.7cqw] flex items-start gap-[0.55cqw] rounded-[0.45cqw] px-[0.5cqw] py-[0.5cqw]" style={{ background: AGENT_THEME.paper }}>
              <Globe className="mt-[0.15cqw] h-[1cqw] w-[1cqw] shrink-0" style={{ color: AGENT_THEME.ink }} aria-hidden />
              <div className="min-w-0">
                <div className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw', fontWeight: 500 }}>{host}</div>
                <div className="truncate" style={{ fontFamily: MONO, fontSize: '0.85cqw', color: ok ? AGENT_THEME.success : AGENT_THEME.ember }}>{status}</div>
              </div>
            </div>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-[0.8cqw] px-[1.4cqw] py-[1.2cqw]">
          <div className="flex items-center justify-between">
            <div style={{ fontFamily: SANS, fontSize: '1.25cqw', fontWeight: 600 }}>Утренний бриф · мебель</div>
            <AgentBadge variant="soft">12 источников</AgentBadge>
          </div>
          {changes.map(([brand, text]) => (
            <AgentCard key={brand} className="flex min-h-0 flex-1 flex-col justify-center gap-[0.35cqw] p-[1cqw]">
              <div style={{ fontFamily: SANS, fontSize: '1.15cqw', fontWeight: 600 }}>{brand}</div>
              <p style={{ fontFamily: SANS, fontSize: '1.1cqw', color: AGENT_THEME.charcoal, lineHeight: 1.4 }}>{text}</p>
            </AgentCard>
          ))}
        </div>
        <aside className="flex w-[22%] shrink-0 flex-col gap-[0.8cqw] border-l px-[1.1cqw] py-[1.2cqw]" style={{ borderColor: AGENT_THEME.hairline }}>
          <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Дайджест</div>
          <Rows items={[['Сайтов', '12'], ['Изменений', '9'], ['Обход', '06:05']]} />
          <div className="mt-auto"><AgentButton><Send className="h-[1cqw] w-[1cqw]" aria-hidden />В Telegram</AgentButton></div>
        </aside>
      </div>
    </Screen>
  );
}

/** Поток краулера: TerminalPanel + метрики обхода. */
function ResearchCrawler() {
  const rows: TerminalRow[] = [
    { kind: 'ok', time: '06:00', text: 'olmebel.ru: цены обновлены', meta: '200' },
    { kind: 'log', time: '06:01', text: 'stolica.ru: новые SKU (40)' },
    { kind: 'log', time: '06:02', text: 'liga.ru: скидка −8% · диваны «Лофт»' },
    { kind: 'log', time: '06:03', text: 'tb-market.ru: blog +1' },
    { kind: 'err', time: '06:04', text: 'rate limit 429 → backoff 30s', meta: '429' },
    { kind: 'ok', time: '06:05', text: 'retry ok: olmebel.ru', meta: '200' },
  ];
  const hosts: [string, string, boolean][] = [
    ['liga.ru', '200', true],
    ['stolica.ru', '200', true],
    ['olmebel.ru', '429→200', false],
    ['tb-market.ru', '200', true],
  ];
  return (
    <Screen>
      <ScreenHeader brand="MarketWatch" period="12 сайтов · каждый час" action="Логи" />
      <div className="mt-[1.4cqw] grid h-[calc(100%-7cqw)] grid-cols-[1.45fr_1fr] gap-[1.2cqw] px-[2cqw] pb-[2cqw]">
        <div className="flex min-h-0 flex-col">
          <TerminalPanel className="h-full" title="crawler · prod" status="live" rows={rows} />
        </div>
        <div className="flex min-h-0 flex-col gap-[0.9cqw]">
          <div className="grid grid-cols-2 gap-[0.8cqw]">
            <StatBlock label="Сайтов" value="12" note="под наблюдением" />
            <StatBlock label="Ретраи" value="2/3" note="rate limit 429" />
          </div>
          <AgentCard className="flex min-h-0 flex-1 flex-col gap-[0.55cqw] p-[1cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>Хосты обхода</div>
            {hosts.map(([host, code, ok]) => (
              <div key={host} className="flex items-center justify-between gap-[0.5cqw]">
                <span className="flex min-w-0 items-center gap-[0.4cqw]">
                  <Globe className="h-[0.95cqw] w-[0.95cqw] shrink-0" style={{ color: AGENT_THEME.ink }} aria-hidden />
                  <span className="truncate" style={{ fontFamily: SANS, fontSize: '1.05cqw' }}>{host}</span>
                </span>
                <AgentBadge variant={ok ? 'success' : 'warn'}>{code}</AgentBadge>
              </div>
            ))}
            <div className="mt-auto tabular-nums" style={{ fontFamily: MONO, fontSize: '0.95cqw', color: AGENT_THEME.slate }}>следующий обход · 07:00</div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}

/** Дайджест недели: список изменений по конкурентам. */
function ResearchDigest() {
  const cards: [string, string, string, string][] = [
    ['Лига Мебели', 'сегодня', 'Цены на диваны +8%, появилась рассрочка 0-0-12.', 'цены'],
    ['Столица', 'вчера', 'Новый раздел «Распродажа склада»: 40 позиций.', 'ассортимент'],
    ['TB Market', '2 дня назад', 'Статья в блоге про экологичные ткани.', 'контент'],
    ['Олмебель', '3 дня назад', 'Скидка −12% на комплекты «Лофт» до конца месяца.', 'промо'],
    ['Домовой', '4 дня назад', 'Запустили подписку на обслуживание диванов.', 'услуги'],
  ];
  return (
    <Screen>
      <ScreenHeader brand="MarketWatch" period="неделя 6, 2026" action="Telegram" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.3cqw] px-[2cqw] pb-[2cqw]">
        <div>
          <div style={{ fontFamily: SANS, fontSize: '1.5cqw', fontWeight: 600 }}>Дайджест недели: рынок мебели</div>
          <div className="mt-[0.4cqw]" style={{ fontFamily: MONO, fontSize: '1.05cqw', color: AGENT_THEME.slate }}>
            9 изменений · 4 минуты чтения
          </div>
        </div>
        {/* Список изменений делит остаток высоты: пять позиций с разделителями. */}
        <AgentCard className="flex min-h-0 flex-1 flex-col p-[1.2cqw]">
          {cards.map(([brand, when, text, tag], i) => (
            <div
              key={brand}
              className="flex flex-1 items-center gap-[1.2cqw]"
              style={i > 0 ? { borderTop: `1px solid ${AGENT_THEME.hairline}` } : undefined}
            >
              <div className="w-[11cqw] shrink-0">
                <div style={{ fontFamily: SANS, fontSize: '1.2cqw', fontWeight: 600 }}>{brand}</div>
                <div style={{ fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}>{when}</div>
              </div>
              <p className="min-w-0 flex-1" style={{ fontFamily: SANS, fontSize: '1.15cqw', color: AGENT_THEME.charcoal, lineHeight: 1.45 }}>
                {text}
              </p>
              <AgentBadge variant={i === 0 ? 'success' : 'soft'}>{tag}</AgentBadge>
            </div>
          ))}
        </AgentCard>
      </div>
    </Screen>
  );
}

/** Сигналы рынка: индикаторы + рекомендация. */
function ResearchSignals() {
  return (
    <Screen>
      <ScreenHeader brand="MarketWatch" period="неделя 6, 2026" />
      <div className="mt-[1.6cqw] flex h-[calc(100%-7cqw)] flex-col gap-[1.4cqw] px-[2cqw] pb-[2cqw]">
        <div className="grid grid-cols-4 gap-[1.1cqw]">
          <StatBlock label="Ценовое давление" value="высокое" note="диваны +8%" />
          <StatBlock label="Новые SKU" value="+37" delta="неделя" />
          <StatBlock label="Спрос" value="+12%" note="категория «Лофт»" />
          <StatBlock label="Промо" value="31%" note="доля скидок" />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr] gap-[1.4cqw]">
          <Bars
            title="Что чаще всего менялось"
            items={[
              ['Цены', '38%', 38],
              ['Ассортимент', '24%', 24],
              ['Контент', '21%', 21],
              ['Услуги', '17%', 17],
            ]}
          />
          <AgentCard className="flex flex-col justify-between gap-[0.8cqw]">
            <div style={{ fontFamily: MONO, fontSize: '1cqw', letterSpacing: '0.1em', textTransform: 'uppercase', color: AGENT_THEME.slate }}>
              Рекомендация агента
            </div>
            <p style={{ fontFamily: SANS, fontSize: '1.2cqw', color: AGENT_THEME.ink, lineHeight: 1.5, fontWeight: 500 }}>
              Конкуренты давят ценой на диваны. Не снижайте маржу — усильте контент «Лофт» и рассрочку.
            </p>
            <div className="flex flex-wrap gap-[0.8cqw]">
              <AgentBadge variant="soft">наблюдение</AgentBadge>
              <AgentBadge variant="success">проверено 12 источниками</AgentBadge>
            </div>
            <div
              className="flex items-center justify-between gap-[0.6cqw] border-t pt-[1cqw]"
              style={{ borderColor: AGENT_THEME.hairline, fontFamily: MONO, fontSize: '1cqw', color: AGENT_THEME.slate }}
            >
              <span>сайтов под наблюдением · 12</span>
              <span className="tabular-nums">обход 06:15</span>
            </div>
          </AgentCard>
        </div>
      </div>
    </Screen>
  );
}

/** Реестр: preview-ключ кейса → четыре экрана в том же порядке, что item.screens. */
export const AGENT_SCREENS: Record<AgentPreviewKey, Array<() => ReactNode>> = {
  support: [SupportDialogue, SupportKnowledge, SupportLogs, SupportDashboard],
  sales: [SalesDialogue, SalesFunnel, SalesBooking, SalesDashboard],
  content: [ContentTask, ContentPlan, ContentBatch, ContentMetrics],
  analytics: [AnalystAsk, AnalystSummary, AnalystSku, AnalystFunnel],
  research: [ResearchBrief, ResearchCrawler, ResearchDigest, ResearchSignals],
};


