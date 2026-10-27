import { AGENT_CASES } from '@/data/agent-cases';
import { buildMetadata } from '@/lib/meta';
import { loadDataJSON } from '@/lib/content';
import type { SiteConfig } from '@/lib/data-types';

export const metadata = buildMetadata({
  title: 'AI-агенты — ka',
  description: 'AI-Agenti za e-commerce da SaaS.',
  path: '/ka/agents',
  languages: { ru: '/agents', en: '/en/agents', ka: '/ka/agents' },
});

export function generateStaticParams() {
  return AGENT_CASES.map((c) => ({ slug: c.slug }));
}

export default function KaAgentsPage() {
  const site = loadDataJSON<SiteConfig>('site-ka.json');

  return (
    <main id="main-content">
      <h1>{site.hero.title_top}</h1>
      <p className="eyebrow">AI-агенты для бизнеса</p>
      <section className="packages">
        <div className="package-card">
          <h3>Пилот</h3>
          <p className="price">от 50 000 ₽</p>
          <ul>
            <li>Аудит базы знаний</li>
            <li>Сборка RAG-бота на Dify</li>
            <li>Тест на 50 вопросах</li>
            <li>Отчет с метриками</li>
          </ul>
          <a href="#" className="cta whitespace-nowrap">Запустить пилот</a>
        </div>
        <div className="package-card">
          <h3>Стандарт</h3>
          <p className="price">от 150 000 ₽</p>
          <ul>
            <li>Все из «Пилот»</li>
            <li>Интеграция с 1С/CRM/Telegram</li>
            <li>Настройка Jev (Rerank + Gate)</li>
            <li>Кастомный интерфейс</li>
            <li>Запуск и обучение</li>
          </ul>
          <a href="#" className="cta whitespace-nowrap">Обсудить проект</a>
        </div>
        <div className="package-card">
          <h3>Enterprise</h3>
          <p className="price">от 350 000 ₽</p>
          <ul>
            <li>Все из «Стандарт»</li>
            <li>Мульти-агентная система</li>
            <li>Сложные интеграции</li>
            <li>SLA и мониторинг</li>
            <li>Обучение команды</li>
          </ul>
          <a href="#" className="cta whitespace-nowrap">Обсудить задачу</a>
        </div>
        <div className="package-card">
          <h3>Поддержка</h3>
          <p className="price">от 30 000 ₽/мес</p>
          <ul>
            <li>Мониторинг качества</li>
            <li>Обновление базы знаний</li>
            <li>Добавление сценариев</li>
            <li>Отчет по метрикам</li>
          </ul>
          <a href="#" className="cta whitespace-nowrap">Подключить поддержку</a>
        </div>
      </section>
    </main>
  );
}