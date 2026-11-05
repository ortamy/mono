/**
 * Реестр превью кейсов /ai-agents.
 *
 * Три визуальные схемы — чат, дашборд метрик и поток логов — собраны
 * мини-макетами в previews/*, а здесь каждому кейсу подставляется своё
 * превью и домен. У sales — отдельный архетип (воронка+диалоги+демо),
 * у analytics и research — интерактивные макеты (ответ цифрами и живой
 * терминал). Ключи совпадают с AgentPreviewKey из data/agent-cases.ts:
 * реестр передаётся в общий CaseScreenshot с /design.
 */
import type { PreviewEntry } from '@/components/design/case-screenshot';
import { AGENT_CASES } from '@/data/agent-cases';
import type { AgentPreviewKey } from '@/data/agent-cases';
import SupportOperatorChat from './previews/support-chat-preview';
import SalesPreview from './previews/sales-preview';
import ContentPreview from './previews/content-preview';
import AnalystPreview from './previews/analyst-preview';
import ResearchPreview from './previews/research-preview';

const salesPreviewData = AGENT_CASES.find((c) => c.slug === 'sales-agent-b2b')?.salesPreview;

/* Кейс «Агент поддержки»: живой интерфейс оператора — три колонки
   (диалоги · чат с Ольгой · контекст агента), тёмная тема. */
const SupportChat = () => <SupportOperatorChat />;

/* Кейс «Sales-агент»: воронка, диалоги и календарь демо. */
const SalesDash = () => (salesPreviewData ? <SalesPreview data={salesPreviewData} /> : null);

/* Кейс «Контент-агент»: очередь SKU, активная карточка и экспорт на WB. */
const ContentChat = () => <ContentPreview />;

/* Кейс «Аналитик маркетплейса»: интерактивный чат — ответ цифрами с
   KPI-блоком, мини-графиком и эффектом печатающего агента. */
const AnalyticsDash = () => <AnalystPreview />;

/* Кейс «Research-агент»: живой терминал — лог появляется по одной строке,
   сайты конкурентов со статусами, сводка и отправка в Telegram. */
const ResearchLogs = () => <ResearchPreview />;

/**
 * Реестр превью: ключ AgentPreviewKey → мини-макет, домен и тема в мокапе.
 *
 * theme дублирует tone соответствующего макета (см. компоненты выше): оба
 * значения обязаны совпадать, иначе data-theme на мокапе разойдётся с
 * палитрой превью. Благодаря ему --d-* внутри макета не тянутся из
 * .design-scope, а светлый чат остаётся светлым в тёмной теме страницы.
 */
export const AGENT_REGISTRY: Record<AgentPreviewKey, PreviewEntry> = {
  support: { Preview: SupportChat, domain: 'mebazon.ru', theme: 'dark' },
  sales: { Preview: SalesDash, domain: 'leadbot.io', theme: 'dark' },
  content: { Preview: ContentChat, domain: 'wbcontent.ru', theme: 'dark' },
  analytics: { Preview: AnalyticsDash, domain: 'sellsight.app', theme: 'light' },
  research: { Preview: ResearchLogs, domain: 'marketwatch.pro', theme: 'dark' },
};
