'use client';

import { useWebMCP } from 'use-webmcp-tool';

import {
  AEO_AUDIT_ANNOTATIONS,
  AEO_AUDIT_INPUT_SCHEMA,
  AEO_AUDIT_TOOL_DESCRIPTION,
  AEO_AUDIT_TOOL_NAME,
  executeAeoAuditTool,
  type AeoAuditArgs,
} from '@/lib/webmcp/aeo-audit-tool';

/**
 * Регистрация инструмента `mono_run_aeo_audit` на странице `/ai-search`.
 *
 * Компонент ничего не рисует и не держит состояния: он существует ровно для
 * того, чтобы набор инструментов страницы совпадал с тем, что на ней видно.
 * Ушёл со страницы — компонент размонтировался — хук отменил регистрацию через
 * AbortSignal, и агент больше не видит инструмент.
 *
 * Почему отдельный компонент, а не регистрация внутри `AuditWidget`:
 *   • виджет рендерится на главной, в карточке товара и на других страницах —
 *     инструмент должен быть только там, где мы его осознанно включили;
 *   • `AuditWidget` остаётся презентационным: он не знает про WebMCP, а знает
 *     только про мост (lib/webmcp/audit-bridge.ts), который к нему обращается.
 *
 * SSR и Strict Mode. `document.modelContext` на сервере нет — хук регистрирует
 * инструмент в `useEffect`, то есть только после гидратации; до этого агент
 * увидит пустой список, и это нормально. Strict Mode в dev монтирует компонент
 * дважды: первый эффект снимается через AbortController, второй регистрирует
 * заново — дубля нет. Имя инструмента одно на страницу, поэтому два экземпляра
 * компонента (если кто-то добавит) перезапишут друг друга, а не создадут два
 * инструмента с одним именем.
 */
export default function WebMcpAeoAuditTool() {
  useWebMCP<AeoAuditArgs, string>({
    name: AEO_AUDIT_TOOL_NAME,
    description: AEO_AUDIT_TOOL_DESCRIPTION,
    inputSchema: AEO_AUDIT_INPUT_SCHEMA,
    annotations: AEO_AUDIT_ANNOTATIONS,
    execute: (args, { signal }) => executeAeoAuditTool(args, { signal }),
  });

  return null;
}
