'use client';

import {
  Bot,
  Code2,
  Crown,
  FlaskConical,
  Play,
  Server,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { actionCount, childrenOf, errorCount, ROOT_AGENT, type RobotAgent } from '@/lib/robots-log';
import { cn } from '@/lib/utils';

/**
 * Дерево агентов: кто кем управляет.
 *
 * Схема нарисована обычными div и border — без графовой библиотеки: узлов
 * единицы, а лишняя зависимость тянет клиентский рантайм на статическую
 * страницу. Соединители — линии толщиной 1px (h-px / w-px) на токене
 * agentos-line, поэтому схема не расползается при смене палитры.
 *
 * Раскладок две, потому что ряд из четырёх карточек на телефоне нечитаем:
 *   - от lg — «орг-чарт»: корень сверху, горизонтальная шина, дети в ряд;
 *   - до lg — «файловое дерево»: дети в колонку с вертикальной шиной слева.
 * Обе строятся рекурсией, поэтому вложенность глубже одного уровня (если её
 * добавят в data/robots-log.json) не потребует правок разметки.
 *
 * Карточка кликабельна целиком и работает фильтром ленты. Кнопка выбора —
 * отдельный <button> на всю площадь карточки (absolute inset-0), а «Запустить»
 * лежит выше по z-index: вкладывать кнопку в кнопку нельзя, а растягивать
 * ссылку псевдоэлементом здесь мешает именно вторая кнопка.
 */

/**
 * Иконка по id агента. Неизвестный id получает нейтрального бота, а не пустое
 * место: данные правятся руками, и новый агент не должен ломать карточку.
 */
const AGENT_ICONS: Record<string, LucideIcon> = {
  supervisor: Crown,
  coder: Code2,
  reviewer: ShieldCheck,
  tester: FlaskConical,
  api: Server,
};

interface AgentsTreeProps {
  /** id агента, по которому сейчас отфильтрована лента; null — фильтра нет. */
  selectedAgentId: string | null;
  onSelect: (agent: RobotAgent) => void;
  onRun: (agent: RobotAgent) => void;
}

export default function AgentsTree({ selectedAgentId, onSelect, onRun }: AgentsTreeProps) {
  return (
    <section
      aria-labelledby="tree-title"
      className="rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-agentos-line px-5 py-4">
        <div className="min-w-0">
          {/* tracking/leading фиксируем явно: витринная типографика `h1,h2`
              рассчитана на крупные кегли, на 14px нужен обычный трекинг. */}
          <h2
            id="tree-title"
            className="text-[14px] font-medium leading-tight tracking-[-0.2px] text-agentos-ink"
          >
            Дерево агентов
          </h2>
          <p className="mt-1 text-[11px] leading-tight text-agentos-faint">
            Нажмите на карточку, чтобы отфильтровать ленту
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[11px] text-agentos-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
          корень
        </span>
      </div>

      <div className="px-4 py-6 sm:px-5">
        {/* Орг-чарт: от lg и шире. Внутренняя ширина ограничена, чтобы при
            одноколоночной раскладке карточки не растягивались в широкие плашки —
            пропорции схемы одинаковы на 1024 и на 1440. */}
        <div className="hidden lg:block">
          <div className="mx-auto w-full max-w-[560px]">
            <DesktopNode
              agent={ROOT_AGENT}
              depth={0}
              selectedAgentId={selectedAgentId}
              onSelect={onSelect}
              onRun={onRun}
            />
          </div>
        </div>

        {/* Колонка: на узких экранах дерево читается как список с отступами. */}
        <div className="lg:hidden">
          <CompactNode
            agent={ROOT_AGENT}
            depth={0}
            selectedAgentId={selectedAgentId}
            onSelect={onSelect}
            onRun={onRun}
          />
        </div>
      </div>
    </section>
  );
}

interface NodeProps extends AgentsTreeProps {
  agent: RobotAgent;
  depth: number;
}

/**
 * Узел орг-чарта: карточка, нисходящая линия и ряд детей под ней.
 *
 * stack=true означает, что карточки этого ряда делят ширину с соседями и
 * получают вертикальную компоновку (иконка над подписью).
 */
function DesktopNode({ agent, depth, stack = false, ...rest }: NodeProps & { stack?: boolean }) {
  const kids = childrenOf(agent.id);

  if (kids.length === 0) {
    return (
      <div className={cn(depth === 0 ? 'mx-auto w-full max-w-[240px]' : 'w-full', stack && 'h-full')}>
        <AgentCard agent={agent} root={depth === 0} stack={stack} {...rest} />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center">
      <div className={cn(depth === 0 ? 'w-full max-w-[240px]' : 'w-full')}>
        <AgentCard agent={agent} root={depth === 0} stack={stack} {...rest} />
      </div>

      <span className="h-6 w-px bg-agentos-line" aria-hidden="true" />

      <div className="relative w-full">
        {/* Горизонтальная шина идёт от центра первой карточки до центра
            последней: при равных колонках это ровно половина колонки с краёв. */}
        <span
          className="absolute top-0 h-px bg-agentos-line"
          style={{ left: `${50 / kids.length}%`, right: `${50 / kids.length}%` }}
          aria-hidden="true"
        />

        <div className="grid" style={{ gridTemplateColumns: `repeat(${kids.length}, minmax(0, 1fr))` }}>
          {kids.map((kid) => (
            <div key={kid.id} className="flex h-full flex-col items-center px-1.5">
              <span className="h-6 w-px shrink-0 bg-agentos-line" aria-hidden="true" />
              <DesktopNode agent={kid} depth={depth + 1} stack={depth === 0} {...rest} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Узел вертикального дерева: карточка и вложенный список детей с шиной слева. */
function CompactNode({ agent, depth, ...rest }: NodeProps) {
  const kids = childrenOf(agent.id);

  return (
    <div className="min-w-0">
      <AgentCard agent={agent} root={depth === 0} {...rest} />

      {kids.length > 0 && (
        <div className="ml-4 mt-3 space-y-3 border-l border-agentos-line pl-4">
          {kids.map((kid) => (
            <div key={kid.id} className="relative">
              {/* Горизонтальный отвод от шины к карточке ребёнка. */}
              <span className="absolute -left-4 top-7 h-px w-4 bg-agentos-line" aria-hidden="true" />
              <CompactNode agent={kid} depth={depth + 1} {...rest} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Карточка агента.
 *
 * Две компоновки одной и той же информации:
 *   - обычная (stack=false) — иконка слева, текст справа: корень дерева и
 *     мобильная колонка, где карточка занимает всю ширину;
 *   - stack=true — иконка сверху, подпись по центру: дети в орг-чарте, где на
 *     карточку приходится ~110px и имя в строку с иконкой не влезает. Такие
 *     карточки растягиваются на высоту ряда (h-full + mt-auto у подвала),
 *     иначе ряд из четырёх штук стоит лесенкой из-за переноса ролей.
 * Счётчик действий берётся из ленты, а не из отдельного поля в JSON: иначе
 * статус жил бы в двух местах и они бы разъезжались.
 *
 * Выбранный агент получает тёмную рамку и подложку — этого достаточно, чтобы
 * связать карточку с фильтром ленты, не добавляя второй акцентный цвет.
 */
function AgentCard({
  agent,
  root,
  stack = false,
  selectedAgentId,
  onSelect,
  onRun,
}: {
  agent: RobotAgent;
  root: boolean;
  stack?: boolean;
  selectedAgentId: string | null;
  onSelect: (agent: RobotAgent) => void;
  onRun: (agent: RobotAgent) => void;
}) {
  const Icon = AGENT_ICONS[agent.id] ?? Bot;
  const actions = actionCount(agent.id);
  const errors = errorCount(agent.id);
  const selected = selectedAgentId === agent.id;

  const iconBox = (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-control border',
        stack ? 'h-7 w-7' : 'h-8 w-8',
        root
          ? 'border-agentos-ink bg-agentos-ink text-white'
          : 'border-agentos-line bg-agentos-soft text-agentos-graphite',
      )}
      aria-hidden="true"
    >
      <Icon size={stack ? 13 : 15} strokeWidth={1.7} />
    </span>
  );

  return (
    <article
      className={cn(
        'group relative w-full rounded-agentos border bg-agentos-card transition-colors duration-200',
        stack ? 'flex h-full flex-col px-2 py-2.5' : 'px-3 py-3',
        selected
          ? 'border-agentos-ink bg-agentos-soft'
          : cn('border-agentos-line hover:border-agentos-ink/35', root && 'border-agentos-ink/25'),
      )}
    >
      {/* Кнопка выбора на всю карточку: визуально её содержимое — сама
          карточка, поэтому имя агента вынесено в aria-label. */}
      <button
        type="button"
        onClick={() => onSelect(agent)}
        aria-pressed={selected}
        aria-label={`Показать в ленте действия агента ${agent.name}`}
        className="absolute inset-0 z-0 rounded-agentos focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-agentos-ink/40"
      />

      {/* Содержимое пропускает клики к кнопке выбора: pointer-events-none. */}
      <div
        className={cn(
          'pointer-events-none relative z-[1]',
          stack ? 'flex flex-1 flex-col items-center text-center' : 'flex items-start gap-2.5',
        )}
      >
        {iconBox}
        <div className="min-w-0">
          <p
            className={cn(
              'font-medium leading-tight text-agentos-ink',
              stack ? 'mt-2 text-[12px]' : 'text-[13px]',
            )}
          >
            {agent.name}
          </p>
          <p
            className={cn(
              'mt-1 text-agentos-faint',
              stack ? 'text-[10px] leading-[1.25]' : 'text-[11px] leading-[1.3]',
            )}
          >
            {agent.role}
          </p>
        </div>
      </div>

      {/* Подвал тоже пропускает клики, кроме самой кнопки запуска: иначе
          пустое место вокруг счётчика было бы мёртвой зоной карточки. */}
      <div
        className={cn(
          'pointer-events-none relative z-[1] flex items-center gap-2 border-t border-agentos-line pt-2',
          stack ? 'mt-auto flex-col' : 'mt-2.5 justify-between',
        )}
      >
        <div className={cn('flex items-center gap-2', stack ? 'w-full justify-center' : 'min-w-0 flex-1')}>
          <span className="whitespace-nowrap text-[10px] text-agentos-muted">
            {actions} {plural(actions, 'действие', 'действия', 'действий')}
          </span>
          {errors > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-agentos-graphite">
              <TriangleAlert size={10} strokeWidth={2} className="text-agentos-down" aria-hidden="true" />
              <span className="sr-only">Сбоев в ленте:</span>
              <span aria-hidden="true">{errors}</span>
            </span>
          ) : (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-agentos-up" aria-hidden="true" />
          )}
        </div>

        <button
          type="button"
          onClick={() => onRun(agent)}
          className={cn(
            'pointer-events-auto inline-flex shrink-0 items-center justify-center gap-1 rounded-control border border-agentos-line bg-agentos-card',
            'font-medium text-agentos-graphite transition-colors duration-200',
            'hover:border-agentos-ink/30 hover:bg-agentos-soft hover:text-agentos-ink',
            'active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-1 focus-visible:ring-offset-agentos-card',
            stack ? 'h-6 w-full px-1 text-[10px]' : 'h-7 px-2 text-[11px]',
          )}
        >
          <Play size={stack ? 9 : 10} strokeWidth={2} aria-hidden="true" />
          <span>Запустить</span>
          <span className="sr-only"> агента {agent.name}</span>
        </button>
      </div>
    </article>
  );
}

/** Русское склонение по числу: 1 действие, 2 действия, 5 действий. */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
