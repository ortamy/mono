'use client';

import { useMemo } from 'react';
import { CircleAlert, CircleCheck, Clock, FilterX, Sparkles, TriangleAlert } from 'lucide-react';
import {
  AGENT_BY_ID,
  activityByHour,
  type HourBucket,
  type RobotAgent,
} from '@/lib/robots-log';
import type { FeedEntry } from '@/components/robots/robots-dashboard';
import { cn } from '@/lib/utils';

/**
 * Лента последних действий агентов — с фильтрами и спарклайном.
 *
 * Строка — список, а не <table>: на телефоне четыре колонки не помещаются, и
 * таблица либо вылезала бы за карточку, либо требовала горизонтального скролла.
 * Один и тот же <li> перестраивается: до xl это две строки (время · агент ·
 * статус, ниже действие), от xl — четыре колонки таблицы. Обёртка с
 * `xl:contents` на широком экране растворяется, и её дети становятся ячейками
 * сетки, поэтому разметка остаётся одной, без дублирования строки.
 *
 * Порог именно xl, а не md: в двухколоночной раскладке страница включается с
 * lg, но лента получает ~500px, и четыре колонки в них превращают каждое
 * действие в столбик из четырёх строк. До xl строке честнее оставаться
 * двухстрочной.
 *
 * Фильтры (агент и «только сбои») комбинируются по «И»: выбранный Coder со
 * включёнными сбоями показывает только его красные строки.
 */

/**
 * Статус. Цвет несёт только иконка: подпись остаётся графитовой, как в бейджах
 * кабинета (components/dashboard/ui.tsx). Иначе лента пестреет и семантика
 * начинает конкурировать с акцентом интерфейса.
 */
const STATUS_META = {
  ok: { label: 'Успешно', Icon: CircleCheck, icon: 'text-agentos-up' },
  error: { label: 'Сбой', Icon: CircleAlert, icon: 'text-agentos-down' },
} as const;

interface LogsFeedProps {
  /** Все записи: мок-запуски этой сессии сверху, затем данные из JSON. */
  entries: FeedEntry[];
  /** Агент, по которому отфильтрована лента; null — фильтра нет. */
  selectedAgent: RobotAgent | null;
  errorsOnly: boolean;
  onToggleErrorsOnly: () => void;
  onResetFilters: () => void;
}

export default function LogsFeed({
  entries,
  selectedAgent,
  errorsOnly,
  onToggleErrorsOnly,
  onResetFilters,
}: LogsFeedProps) {
  const visible = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (!selectedAgent || entry.agent === selectedAgent.id) &&
          (!errorsOnly || entry.status === 'error'),
      ),
    [entries, selectedAgent, errorsOnly],
  );

  // График строится по видимому срезу: фильтр по агенту меняет и профиль
  // активности, а не только список под ним.
  const buckets = useMemo(() => activityByHour(visible), [visible]);

  const filtered = Boolean(selectedAgent) || errorsOnly;
  const errorTotal = entries.filter((entry) => entry.status === 'error').length;
  const hasActivity = buckets.some((bucket) => bucket.count > 0);

  return (
    <section
      aria-labelledby="logs-title"
      className="flex min-w-0 flex-col rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4">
        <div className="min-w-0">
          {/* tracking сбрасываем явно: глобальное `h1,h2` в globals.css задаёт
              -2.5px, и на 14px подпись слипается в одно слово. */}
          <h2
            id="logs-title"
            className="text-[14px] font-medium leading-tight tracking-[-0.2px] text-agentos-ink"
          >
            Лента действий
          </h2>
          <p className="mt-1 text-[11px] leading-tight text-agentos-faint">
            {filtered
              ? `Показано ${visible.length} из ${entries.length}`
              : `${entries.length} записей, из них ${errorTotal} со сбоем`}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] text-agentos-muted">
          <Clock size={11} strokeWidth={1.8} aria-hidden="true" />
          сегодня
        </span>
      </div>

      {/* Панель фильтров: слева — состояние (какой агент выбран), справа —
          переключатель сбоев. На телефоне элементы переносятся в колонку. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-agentos-line px-5 py-3">
        {selectedAgent ? (
          <button
            type="button"
            onClick={onResetFilters}
            aria-label={`Сбросить фильтр по агенту ${selectedAgent.name}`}
            className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-control border border-agentos-ink/25 bg-agentos-soft px-2 text-[11px] font-medium text-agentos-ink transition-colors hover:border-agentos-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            <span className="truncate">{selectedAgent.name}</span>
            <span aria-hidden="true" className="text-agentos-muted">
              ×
            </span>
          </button>
        ) : (
          <span className="text-[11px] text-agentos-faint">Все агенты</span>
        )}

        <button
          type="button"
          onClick={onToggleErrorsOnly}
          aria-pressed={errorsOnly}
          className={cn(
            'ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 rounded-control border px-2.5 text-[11px] font-medium transition-colors duration-200',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
            errorsOnly
              ? 'border-agentos-down/40 bg-agentos-down/[0.06] text-agentos-graphite'
              : 'border-agentos-line bg-agentos-card text-agentos-muted hover:border-agentos-ink/25 hover:text-agentos-ink',
          )}
        >
          <TriangleAlert
            size={11}
            strokeWidth={1.9}
            aria-hidden="true"
            className={cn('shrink-0', errorsOnly ? 'text-agentos-down' : 'text-agentos-faint')}
          />
          Показать только сбои
        </button>
      </div>

      {/* Пустой срез не рисует ось: ряд нулевых засечек читался бы как
          «график есть, но данных нет» и дублировал бы пустое состояние ниже. */}
      {hasActivity && <ActivitySparkline buckets={buckets} />}

      {/* Заголовок колонок — только там, где строка действительно табличная. */}
      <div
        aria-hidden="true"
        className="hidden grid-cols-[56px_120px_1fr_104px] gap-4 border-b border-agentos-line px-5 py-2 text-[10px] uppercase tracking-[0.1em] text-agentos-faint xl:grid"
      >
        <span>Время</span>
        <span>Агент</span>
        <span>Действие</span>
        <span className="text-right">Статус</span>
      </div>

      {visible.length === 0 ? (
        <EmptyState filtered={filtered} onResetFilters={onResetFilters} />
      ) : (
        <ol className="min-w-0 flex-1">
          {visible.map((entry, index) => (
            <LogRow key={`${entry.time}-${entry.agent}-${index}`} entry={entry} />
          ))}
        </ol>
      )}
    </section>
  );
}

/** Геометрия спарклайна в единицах viewBox (они же пиксели при масштабе 1). */
const SLOT = 36; // ширина колонки одного часа
const BAR_W = 28; // ширина столбика внутри колонки
const CHART_H = 40; // высота области столбиков
const LABEL_H = 12; // полоса подписей под осью

/**
 * Спарклайн активности по часам — простой инлайновый SVG, без библиотек
 * графиков: ради нескольких столбиков recharts весит больше, чем вся страница.
 *
 * Ширина viewBox пропорциональна числу часов, поэтому холст не растягивается:
 * два часа дают компактную пару столбиков, сутки — полосу на всю ширину. Раньше
 * здесь был `preserveAspectRatio="none"` на фиксированных 100 единицах, и при
 * двух часах каждый столбик превращался в плашку на пол-ленты.
 *
 * Нулевой час остаётся видимой засечкой: иначе разрыв выглядел бы как
 * «данных нет», а не как «в этот час ничего не было».
 */
function ActivitySparkline({ buckets }: { buckets: HourBucket[] }) {
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const busiest = buckets.reduce<HourBucket | null>(
    (best, bucket) => (bucket.count > 0 && (!best || bucket.count > best.count) ? bucket : best),
    null,
  );

  // Подписи под каждым столбиком до шести часов; дальше — только крайние,
  // иначе на телефоне метки сливаются в кашу.
  const labelEveryBar = buckets.length <= 6;
  const canvasWidth = Math.max(buckets.length, 1) * SLOT;

  return (
    <div className="border-b border-agentos-line px-5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex items-center gap-1.5 text-[11px] text-agentos-muted">
          <Sparkles size={11} strokeWidth={1.8} aria-hidden="true" className="text-agentos-faint" />
          Активность по часам
        </p>
        <p className="shrink-0 text-[11px] tabular-nums text-agentos-faint">
          {total > 0 ? `${total} за срез` : 'нет данных'}
          {busiest && (
            <span className="hidden sm:inline">
              {' · '}пик {busiest.label} — {busiest.count}
            </span>
          )}
        </p>
      </div>

      {/* Ширина холста считается по числу часов (36 на колонку) и упирается в
          ширину панели: два часа дают компактную пару столбиков, сутки — полосу
          на всю ленту. Без этого растянутый viewBox превращал пару столбиков в
          две плашки на пол-экрана. */}
      <svg
        role="img"
        aria-label={
          buckets.length > 0
            ? `Действия по часам: ${buckets.map((b) => `${b.label} — ${b.count}`).join(', ')}`
            : 'Действий за выбранный период нет'
        }
        viewBox={`0 0 ${canvasWidth} ${CHART_H + LABEL_H}`}
        style={{ width: `${canvasWidth}px` }}
        preserveAspectRatio="xMinYMax meet"
        className="mt-2 block h-auto max-w-full overflow-visible"
      >
        {/* Ось: без неё нулевые часы не читаются как нули. */}
        <line
          x1="0"
          y1={CHART_H + 0.5}
          x2={canvasWidth}
          y2={CHART_H + 0.5}
          className="stroke-agentos-line"
          strokeWidth="1"
        />

        {buckets.map((bucket, index) => {
          // Минимум 2px: нулевой час должен оставить засечку на оси.
          const height = bucket.count === 0 ? 2 : Math.max(6, Math.round((bucket.count / peak) * (CHART_H - 6)));
          return (
            <rect
              key={bucket.hour}
              x={index * SLOT + (SLOT - BAR_W) / 2}
              y={CHART_H - height}
              width={BAR_W}
              height={height}
              rx="2"
              className={cn(
                'transition-colors duration-200',
                bucket.count === 0
                  ? 'fill-agentos-line'
                  : bucket.count === peak
                    ? 'fill-agentos-ink'
                    : 'fill-agentos-faint',
              )}
            >
              <title>{`${bucket.label} — ${bucket.count}`}</title>
            </rect>
          );
        })}

        {/* Подписи живут в том же холсте, поэтому не разъезжаются со столбиками
            при масштабировании. До шести часов подписываем каждый, дальше —
            только крайние: на телефоне метки сливаются в кашу. */}
        {buckets.map((bucket, index) =>
          labelEveryBar || index === 0 || index === buckets.length - 1 ? (
            <text
              key={bucket.hour}
              x={index * SLOT + SLOT / 2}
              y={CHART_H + LABEL_H - 1}
              textAnchor="middle"
              fontSize="9"
              className="fill-agentos-faint"
            >
              {bucket.label}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

/** Пустой результат фильтра: объясняем причину и даём выход одним нажатием. */
function EmptyState({ filtered, onResetFilters }: { filtered: boolean; onResetFilters: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
      <span
        className="flex h-9 w-9 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg text-agentos-faint"
        aria-hidden="true"
      >
        <FilterX size={15} strokeWidth={1.8} />
      </span>
      <p className="mt-3 text-[13px] font-medium text-agentos-ink">
        {filtered ? 'Под фильтр ничего не подошло' : 'Записей пока нет'}
      </p>
      <p className="mt-1 max-w-[300px] text-[12px] leading-[1.5] text-agentos-muted">
        {filtered
          ? 'У выбранного агента нет действий с таким статусом. Снимите фильтры, чтобы увидеть всю ленту.'
          : 'Запустите задачу на карточке агента — запись появится здесь.'}
      </p>
      {filtered && (
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-3 inline-flex h-8 items-center justify-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
        >
          Сбросить фильтры
        </button>
      )}
    </div>
  );
}

function LogRow({ entry }: { entry: FeedEntry }) {
  const agent = AGENT_BY_ID.get(entry.agent);
  const status = STATUS_META[entry.status] ?? STATUS_META.ok;
  const StatusIcon = status.Icon;

  return (
    <li className="border-b border-agentos-line/70 px-5 py-3 last:border-b-0 xl:grid xl:grid-cols-[56px_120px_1fr_104px] xl:items-center xl:gap-4">
      <div className="flex items-baseline gap-2.5 xl:contents">
        <span className="shrink-0 text-[11px] tabular-nums leading-none text-agentos-faint xl:order-1 xl:text-[12px]">
          {entry.time}
        </span>

        <span className="min-w-0 text-[12px] font-medium leading-none text-agentos-ink xl:order-2 xl:truncate">
          {agent?.name ?? entry.agent}
        </span>

        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[11px] leading-none text-agentos-graphite xl:order-4 xl:ml-0 xl:justify-end">
          <StatusIcon size={13} strokeWidth={1.9} aria-hidden="true" className={cn('shrink-0', status.icon)} />
          {status.label}
        </span>
      </div>

      <div className="mt-1.5 min-w-0 xl:order-3 xl:mt-0">
        <p className="min-w-0 text-[13px] leading-[1.45] text-agentos-muted">{entry.action}</p>
        {entry.task && (
          <p className="mt-1 min-w-0 border-l border-agentos-line pl-2 text-[12px] leading-[1.45] text-agentos-faint">
            {entry.task}
          </p>
        )}
      </div>
    </li>
  );
}
