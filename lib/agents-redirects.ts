/**
 * Редиректы локали раздела агентов.
 *
 * Канон RU — `/agents` (без /ru). `/ru/agents` и вложенные пути
 * отдаём 301 на `/agents`. Корень `/en` ведёт на английский лендинг,
 * сам `/en/agents` не трогаем — иначе получится петля.
 */
export interface AgentsRedirect {
  source: string;
  destination: string;
  permanent?: boolean;
  statusCode?: number;
}

const MOVED_PERMANENTLY = 301;

function moved(source: string, destination: string): AgentsRedirect {
  return { source, destination, permanent: false, statusCode: MOVED_PERMANENTLY };
}

export function agentsRedirects(): AgentsRedirect[] {
  return [
    moved('/ru/agents', '/agents/'),
    moved('/ru/agents/', '/agents/'),
    moved('/ru/agents/:path*', '/agents/:path*'),
    moved('/en', '/en/agents/'),
    moved('/en/', '/en/agents/'),
  ];
}
