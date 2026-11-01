/**
 * «Зрение» маркетинг-стратега: канон соцсетей плюс график публикаций блога.
 *
 * Стратегия живёт в промптбуке (миграция 052, вкладка «Промптбуки»): владелец
 * правит её в админке, а не в репозитории. Поэтому читаем карточку по
 * заголовку, а не литерал из модуля. Модульный текст — запасной вариант:
 * если таблицы нет (миграция не применена) или карточку переименовали, агент
 * всё равно получает канон, а не пустой блок.
 *
 * График блога — второй, независимый источник: без него план на неделю не
 * связан с тем, что реально выходит на сайте. Читается тем же фетчером, что у
 * `content-scheduler`, чтобы формат блока был один.
 *
 * Функция не бросает: недоступный источник — это предупреждение в лог и работа
 * по тому, что есть. Упавший промптбук не должен превращать запуск в 502.
 */
import { SOCIAL_STRATEGY_CONTENT, SOCIAL_STRATEGY_TITLE } from '@/lib/promptbooks/social-strategy';
import { listPromptbooks } from '@/lib/promptbooks/store';

import { fetchBlogSchedule } from './blog-fetcher';

/**
 * Потолок текста стратегии в промпте. Промптбук вмещает 20 000 символов, но
 * отчёт агента ограничен токенами: 12 000 символов канона плюс график и ответ
 * модели уже упираются в бюджет. Хвост сверх лимита отбрасывается, а не режется
 * посреди слова.
 */
const MAX_STRATEGY_CHARS = 12_000;

export interface SocialStrategySource {
  /** Текст канона: из админки, если карточка нашлась, иначе из модуля. */
  strategy: string;
  /** Откуда взят текст — видно в логе и в тесте. */
  origin: 'promptbook' | 'module';
  /** График публикаций блога, готовый к вставке в промпт. */
  blogSchedule: string;
}

function clampStrategy(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_STRATEGY_CHARS) return trimmed;
  return `${trimmed.slice(0, MAX_STRATEGY_CHARS).trimEnd()}...`;
}

function isStrategyTitle(title: string): boolean {
  return title.trim().toLowerCase() === SOCIAL_STRATEGY_TITLE.toLowerCase();
}

/**
 * Прочитать канон и график блога.
 *
 * `origin: 'module'` — сигнал, что карточку не нашли: либо миграция 052 ещё не
 * применена, либо заголовок в админке переименовали. Это не ошибка, но
 * достаточно повода для `console.warn`, иначе расхождение останется незаметным.
 */
export async function fetchSocialStrategy(): Promise<SocialStrategySource> {
  let strategy = SOCIAL_STRATEGY_CONTENT;
  let origin: SocialStrategySource['origin'] = 'module';

  try {
    const { promptbooks } = await listPromptbooks();
    const card = promptbooks.find((row) => isStrategyTitle(row.title));
    if (card && card.content.trim()) {
      strategy = card.content;
      origin = 'promptbook';
    } else {
      console.warn(
        '[agents/tools/social-strategy] promptbook "%s" not found — using the bundled strategy',
        SOCIAL_STRATEGY_TITLE,
      );
    }
  } catch (error) {
    console.warn(
      '[agents/tools/social-strategy] promptbook read failed, using the bundled strategy:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
  }

  return {
    strategy: clampStrategy(strategy),
    origin,
    blogSchedule: fetchBlogSchedule(),
  };
}
