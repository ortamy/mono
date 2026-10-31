/**
 * Общая модель CRM-раздела админки: проекты (пайплайн продаж) и ретейнеры
 * (ежемесячная выручка, MRR).
 *
 * Модуль изоморфный: его импортируют серверные роуты /api/admin/projects и
 * /api/admin/retainers и клиентская панель админки. Поэтому здесь только типы и
 * константы — ни `node:*`, ни `next/server`, ни Supabase: иначе модуль попал бы
 * в клиентский бандл вместе с серверными зависимостями.
 *
 * Поля в camelCase — так их отдаёт API и так их ждёт панель. Колонки в БД
 * snake_case; преобразование живёт в роутах, по одному маленькому мапперу на
 * ресурс. Суммы в долларах, даты — строки ISO/`YYYY-MM-DD`, как их отдаёт
 * PostgREST.
 */

/** Тип проекта: готовый Agent OS или разработка под клиента. */
export type ProjectType = 'agent-os' | 'custom-dev';

/** Этапы пайплайна. `won` — сделка закрыта, `delivered` — проект сдан. */
export type ProjectStatus =
  | 'lead'
  | 'discovery'
  | 'proposal'
  | 'negotiation'
  | 'won'
  | 'delivered'
  | 'lost';

/** Состояние ретейнера: `paused` — заморожен, `cancelled` — договор закрыт. */
export type RetainerStatus = 'active' | 'paused' | 'cancelled';

/** Проект в пайплайне. Все поля непустые: NULL из БД роуты приводят к ''. */
export interface Project {
  id: string;
  clientName: string;
  company: string;
  contact: string;
  projectType: ProjectType;
  totalValueUsd: number;
  status: ProjectStatus;
  notes: string;
  createdAt: string;
}

/** Ретейнер (ежемесячная выручка). `projectId` может быть null. */
export interface Retainer {
  id: string;
  projectId: string | null;
  clientName: string;
  monthlyValueUsd: number;
  nextBillingDate: string;
  status: RetainerStatus;
  notes: string;
  createdAt: string;
}

/** Варианты для селектов формы; порядок — как в пайплайне. */
export const PROJECT_TYPES: ProjectType[] = ['agent-os', 'custom-dev'];

/** Все этапы в порядке движения сделки. */
export const PROJECT_STATUSES: ProjectStatus[] = [
  'lead',
  'discovery',
  'proposal',
  'negotiation',
  'won',
  'delivered',
  'lost',
];

/** Все состояния ретейнера. */
export const RETAINER_STATUSES: RetainerStatus[] = ['active', 'paused', 'cancelled'];
