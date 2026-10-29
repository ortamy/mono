import { headerUserFromCookies } from '@/lib/accounts/header-session';

import SiteHeader from './site-header';

/**
 * Серверная обёртка шапки: читает HttpOnly-сессию и передаёт профиль в
 * клиентский `SiteHeader`.
 *
 * Зачем обёртка, а не `cookies()` внутри самого SiteHeader: SiteHeader — клиентский
 * компонент (поповер профиля, бургер, тема), а `next/headers` работает только на
 * сервере. Обёртка остаётся серверной, поэтому первый HTML уже содержит имя,
 * email и роль — кнопки входа не успевают мигнуть.
 *
 * Побочный эффект: страницы, которые рендерят шапку, становятся динамическими
 * (персональный HTML нельзя кэшировать общим CDN-кэшем). Для анонимного
 * посетителя это не добавляет запросов к БД: без куки `headerUserFromCookies`
 * выходит сразу. Страницы со своим клиентским шеллом (docs) продолжают
 * импортировать `SiteHeader` напрямую.
 */
export default async function SiteHeaderServer() {
  const user = await headerUserFromCookies();
  return <SiteHeader user={user} />;
}
