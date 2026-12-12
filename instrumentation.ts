/**
 * Хук инициализации Next.js: код, который выполняется один раз при старте
 * серверного инстанса (документация: node_modules/next/dist/docs/
 * app/guides/instrumentation.md).
 *
 * Здесь запускается только внутрипроцессный ритм проб контура. Почему:
 * внешний GitHub cron для расписания раз в 15 минут выполнялся раз в 15+ часов, и
 * молчание проб выглядело как «всё хорошо». Машина Fly работает постоянно,
 * поэтому таймер в процессе даёт настоящий 15-минутный ритм.
 *
 * Важно: `register()` должен завершиться до того, как сервер начнёт принимать
 * запросы, поэтому тяжёлую работу сюда не кладём — таймер только запускается.
 */
export async function register(): Promise<void> {
  // Только Node-рантайм: на Edge нет ни таймеров такой длительности, ни доступа
  // к серверным сторам, которыми пользуются пробы.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // Сборка тоже импортирует этот файл — сетевые пробы на этапе `next build`
  // бессмысленны и тормозят сборку.
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  const { startServiceChecksTicker } = await import('./lib/cron/service-checks-ticker');
  startServiceChecksTicker();
}
