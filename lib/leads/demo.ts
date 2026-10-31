/**
 * Признак демо/тестовой заявки — один для метрик админки и для бейджа в таблице.
 *
 * Почему отдельным модулем, а не `.filter((lead) => !lead.source.includes('demo'))`
 * по месту: подстрочное совпадение ломает реальную воронку. `source = 'demo'` —
 * это не сид, а живые брони с витрин `/demo/*`
 * (components/demo/demo-booking-form.tsx), и их нельзя выкидывать из метрик.
 * Поэтому исключение строится по явному списку маркеров, а реальный источник
 * `demo` закреплён в `REAL_SOURCES`: если появится новый настоящий источник со
 * словом demo/test в названии, его достаточно добавить туда.
 *
 * Модуль изоморфный: его импортируют серверные сторы, агрегатор метрик и
 * клиентская таблица заявок. Ни `fs`, ни Supabase здесь нет.
 */

/** Настоящие источники, которые нельзя путать с сидом, хотя в них есть «demo». */
const REAL_SOURCES = new Set(['demo']);

/** Точные значения source, которые означают демо/тест. */
const DEMO_SOURCES = new Set(['demo-seed', 'demo-test', 'test', 'test-seed', 'qa']);

/**
 * Демо/тестовый источник заявки.
 *
 * Точные маркеры — из `DEMO_SOURCES`; префиксы `test-`/`test_` — на будущие
 * прогоны (`test-e2e`, `test_smoke`). `demo`/`seed` в середине строки тоже
 * считаются маркером (например, `widget-demo`, `landing-seed`), кроме значений
 * из `REAL_SOURCES`.
 */
export function isDemoLeadSource(source?: string | null): boolean {
  const value = (source ?? '').trim().toLowerCase();
  if (!value || REAL_SOURCES.has(value)) return false;

  return (
    DEMO_SOURCES.has(value) ||
    value.startsWith('test-') ||
    value.startsWith('test_') ||
    value.includes('demo') ||
    value.includes('seed')
  );
}

/** Минимальная форма заявки для проверки: источник и служебный payload. */
export interface DemoLeadShape {
  source: string;
  payload?: Record<string, unknown> | null;
}

/**
 * Заявка создана демо-данными.
 *
 * Кроме `source` проверяем `payload.demo`/`payload.demo_seed`: заявки из
 * демо-виджета приходят с `source = 'widget-pilot'` (общий источник с реальными
 * пилотами), и отличить их можно только по служебному флагу.
 */
export function isDemoLead(lead: DemoLeadShape): boolean {
  if (isDemoLeadSource(lead.source)) return true;
  return lead.payload?.demo === true || lead.payload?.demo_seed === true;
}
