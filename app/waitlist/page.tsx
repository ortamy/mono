import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Clock3,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';

import RobotMark from '@/components/brand/robot-mark';
import FlowPreview from '@/components/waitlist/flow-preview';
import Reveal from '@/components/waitlist/reveal';
import WaitlistForm from '@/components/waitlist/waitlist-form';
import { buildMetadata } from '@/lib/meta';

import './waitlist.css';

/**
 * /waitlist — кампанийный лендинг закрытого пилота getmono.site.
 *
 * В отличие от главной (/), эта страница продаёт не каталог, а одну
 * архитектурную идею: LLM переводит запрос в данные, а детерминированный
 * код-валидатор проверяет цену, слот и правила до записи в CRM. Поэтому здесь
 * свой тёмный визуальный контур (палитра и свечения — осознанное исключение
 * из docs/ui/RULES.md §2.1), без публичной шапки и без плавающего виджета:
 * единственное действие на странице — заявка в waitlist.
 *
 * Страница закрыта от индексации: это waitlist, а не публичный продукт.
 * Ссылка из Threads ведёт сюда напрямую.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Ранний доступ: AI под контролем кода',
  description:
    'Закрытый пилот getmono.site: LLM общается как человек, а строгий код-валидатор проверяет цены, слоты и правила до записи в Altegio, Bitrix24 или amoCRM. 0% выдумок, 100% прозрачные логи.',
  ogTitle: 'getmono.site — ранний доступ',
  ogDescription:
    'Архитектура двойного контроля для AI-администратора: нейросеть переводит запрос в данные, код проверяет каждое действие до записи в CRM. Осталось 7 из 10 мест.',
  path: '/waitlist',
  robots: { index: false, follow: false },
});

const CRM_OPTIONS = ['Altegio / YCLIENTS', 'Bitrix24', 'amoCRM', 'Другая / Пока нет'] as const;

type AuditRow = {
  time: string;
  client: string;
  initials: string;
  security: string;
  validation: string;
  result: 'VERIFIED' | 'BLOCKED';
  blocked?: boolean;
};

const AUDIT_ROWS: AuditRow[] = [
  {
    time: '21:41:07',
    client: 'Анна К.',
    initials: 'АК',
    security: 'Подпись сессии валидна',
    validation: 'Услуга: чистка лица · 4 900 ₽',
    result: 'VERIFIED',
  },
  {
    time: '21:42:19',
    client: 'Игорь П.',
    initials: 'ИП',
    security: 'Прайс совпадает с базой',
    validation: 'Altegio: запись #A-1842',
    result: 'VERIFIED',
  },
  {
    time: '23:58:12',
    client: 'Марина С.',
    initials: 'МС',
    security: 'Нерабочее время',
    validation: 'Слот 23:58 вне окна 09:00–21:00',
    result: 'BLOCKED',
    blocked: true,
  },
  {
    time: '21:44:55',
    client: 'Олег В.',
    initials: 'ОВ',
    security: 'Слот свободен',
    validation: 'Bitrix24: сделка #4821',
    result: 'VERIFIED',
  },
];

const BOT_FAILURES = [
  'ИИ имеет прямой доступ к базе и прайсу.',
  'Может придумать несуществующую услугу или скидку.',
  '«Чёрный ящик»: непонятно, почему бот ошибся.',
  'Приходится перепроверять каждую заявку вручную.',
];

const MONO_CONTROL = [
  'ИИ работает только как переводчик на язык данных.',
  'Жёсткий код проверяет цены, расписание и правила до записи в CRM.',
  'Прозрачный лог (Audit Trail) каждого шага в реальном времени.',
  'Безопасная работа 24/7 без присмотра менеджеров.',
];

export default function WaitlistPage() {
  return (
    <div className="wl-root">
      <div className="wl-atmosphere" aria-hidden="true">
        <div className="wl-glow wl-glow-blue" />
        <div className="wl-glow wl-glow-violet" />
        <div className="wl-glow wl-glow-green" />
        <div className="wl-grid" />
        <div className="wl-noise" />
      </div>

      <header className="wl-header">
        <div className="wl-container wl-header-inner">
          <a href="#top" className="wl-brand" aria-label="getmono.site — наверх">
            <span className="wl-brand-mark">
              <RobotMark size={25} />
            </span>
            <span className="wl-brand-word">
              getmono<span className="wl-brand-dot">.site</span>
            </span>
          </a>

          <div className="wl-header-right">
            <span className="wl-status-pill">
              <span className="wl-status-dot" aria-hidden="true" />
              <span className="wl-status-copy">
                Закрытая бета: осталось <strong>7</strong> из 10 мест
              </span>
            </span>
            <a href="#waitlist" className="wl-btn wl-btn-primary wl-btn-sm">
              Подать заявку
              <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      <main id="main-content">
        <section id="top" className="wl-hero" aria-labelledby="wl-hero-title">
          <div className="wl-container wl-hero-grid">
            <div className="wl-hero-copy">
              <span className="wl-badge wl-badge-blue">
                <ShieldCheck size={14} strokeWidth={1.8} aria-hidden="true" />
                <span>Архитектура двойного контроля</span>
                <span className="wl-badge-sep" aria-hidden="true" />
                <span className="wl-mono wl-badge-accent">Zero hallucinations</span>
              </span>

              <h1 id="wl-hero-title" className="wl-h1">
                <span className="wl-h1-line">Перестаньте бояться,</span>
                <span className="wl-h1-line">что ИИ-бот сольёт ваши цены</span>
                <span className="wl-h1-line">
                  или сломает <em>CRM</em>
                </span>
              </h1>

              <p className="wl-lead">
                Ставим жёсткий программный контроль между нейросетью и вашей базой данных
                (Altegio, Bitrix24, amoCRM). ИИ общается как человек, но каждое действие
                проверяет строгий код-валидатор. <strong>0% выдумок, 100% прозрачные логи</strong>.
              </p>

              <div className="wl-hero-actions">
                <a href="#waitlist" className="wl-btn wl-btn-primary wl-btn-lg">
                  Получить доступ
                  <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
                </a>
                <a href="#audit" className="wl-hero-link">
                  Смотреть логи
                  <ArrowDown size={15} strokeWidth={1.8} aria-hidden="true" />
                </a>
              </div>

              <p className="wl-cta-note">Персональное внедрение для первых 10 компаний</p>

              <ul className="wl-facts" aria-label="Ключевые показатели">
                <li>
                  <strong>0%</strong>
                  <span>выдуманных цен</span>
                </li>
                <li>
                  <strong>100%</strong>
                  <span>действий в логе</span>
                </li>
                <li>
                  <strong>24/7</strong>
                  <span>без менеджера</span>
                </li>
              </ul>
            </div>

            <FlowPreview />
          </div>

          <div className="wl-container">
            <div className="wl-integrations" aria-label="Поддерживаемые CRM">
              <span className="wl-integrations-label">
                <Workflow size={14} strokeWidth={1.8} aria-hidden="true" />
                Подключаем
              </span>
              <span className="wl-integration">Altegio / YCLIENTS</span>
              <span className="wl-integration">Bitrix24</span>
              <span className="wl-integration">amoCRM</span>
              <span className="wl-integration wl-integration-muted">и ваши webhooks</span>
            </div>
          </div>
        </section>

        <section id="difference" className="wl-section" aria-labelledby="wl-difference-title">
          <div className="wl-container">
            <Reveal className="wl-section-head">
              <p className="wl-eyebrow">
                <span className="wl-eyebrow-index">01</span>
                <span>Контур контроля</span>
              </p>
              <h2 id="wl-difference-title" className="wl-h2">
                Обычные боты доверяют модели.
                <br />
                <span className="wl-text-gradient">getmono доверяет коду.</span>
              </h2>
              <p className="wl-section-lead">
                Разница не в модели, а в том, что стоит между моделью и вашей CRM.
                Слева — типичный доступ «напрямую». Справа — детерминированный контур,
                где ни одно действие не проходит без проверки.
              </p>
            </Reveal>

            <div className="wl-compare-grid">
              <Reveal className="wl-compare-card wl-compare-danger" delay={40}>
                <div className="wl-compare-top">
                  <span className="wl-compare-icon wl-compare-icon-danger">
                    <ShieldAlert size={20} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <span className="wl-tag wl-tag-danger">Без контроля</span>
                </div>
                <h3 className="wl-card-title">Обычный ИИ-бот</h3>
                <p className="wl-card-subtitle">Модель сама решает, что записать в базу.</p>
                <ul className="wl-list wl-list-danger">
                  {BOT_FAILURES.map((item) => (
                    <li key={item}>
                      <span className="wl-list-icon" aria-hidden="true">
                        <X size={13} strokeWidth={2.2} />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="wl-card-result wl-card-result-danger">
                  <span>Итог</span>
                  <strong>Дорого, страшно, вручную</strong>
                </div>
              </Reveal>

              <Reveal className="wl-compare-card wl-compare-good" delay={120}>
                <div className="wl-compare-top">
                  <span className="wl-compare-icon wl-compare-icon-good">
                    <ShieldCheck size={20} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <span className="wl-tag wl-tag-good">Двойной контроль</span>
                </div>
                <h3 className="wl-card-title">Контур getmono</h3>
                <p className="wl-card-subtitle">Модель переводит. Код проверяет. Лог фиксирует.</p>
                <ul className="wl-list wl-list-good">
                  {MONO_CONTROL.map((item) => (
                    <li key={item}>
                      <span className="wl-list-icon" aria-hidden="true">
                        <Check size={13} strokeWidth={2.4} />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <div className="wl-card-result wl-card-result-good">
                  <span>Итог</span>
                  <strong>Предсказуемо, прозрачно, 24/7</strong>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        <section id="audit" className="wl-section wl-section-audit" aria-labelledby="wl-audit-title">
          <div className="wl-container">
            <Reveal className="wl-section-head">
              <p className="wl-eyebrow">
                <span className="wl-eyebrow-index">02</span>
                <span>Audit trail</span>
              </p>
              <h2 id="wl-audit-title" className="wl-h2">
                Каждый шаг виден.
                <br />
                <span className="wl-text-gradient">Каждое действие проверено.</span>
              </h2>
              <p className="wl-section-lead">
                Не «доверьтесь магии», а журнал решений: что пришло, какие параметры
                извлекла модель, какое правило сработало и что попало в CRM.
              </p>
            </Reveal>

            <Reveal className="wl-console" delay={80}>
              <div className="wl-console-bar">
                <div className="wl-console-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="wl-console-title">
                  <Terminal size={14} strokeWidth={1.8} aria-hidden="true" />
                  <span>audit.trace</span>
                  <span className="wl-console-sep" aria-hidden="true">
                    /
                  </span>
                  <span className="wl-console-muted">waitlist.demo</span>
                </div>
                <span className="wl-live">
                  <span className="wl-live-dot" aria-hidden="true" />
                  LIVE
                </span>
              </div>

              <div className="wl-table-wrap">
                <table className="wl-table">
                  <caption className="wl-sr-only">
                    Демонстрационный журнал проверок AI-администратора
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Время</th>
                      <th scope="col">Клиент</th>
                      <th scope="col">Проверка безопасности</th>
                      <th scope="col">Валидация прайса / CRM</th>
                      <th scope="col">Итог</th>
                    </tr>
                  </thead>
                  <tbody>
                    {AUDIT_ROWS.map((row) => (
                      <tr key={`${row.time}-${row.client}`} className={row.blocked ? 'wl-row-blocked' : undefined}>
                        <td data-label="Время">
                          <span className="wl-time">{row.time}</span>
                        </td>
                        <td data-label="Клиент">
                          <span className="wl-client">
                            <span className="wl-avatar" aria-hidden="true">
                              {row.initials}
                            </span>
                            <span>{row.client}</span>
                          </span>
                        </td>
                        <td data-label="Проверка безопасности">
                          <span className="wl-security">
                            {row.blocked ? (
                              <ShieldAlert size={14} strokeWidth={1.8} aria-hidden="true" />
                            ) : (
                              <Check size={14} strokeWidth={2} aria-hidden="true" />
                            )}
                            {row.security}
                          </span>
                        </td>
                        <td data-label="Валидация прайса / CRM">
                          <span className={row.blocked ? 'wl-validation wl-validation-danger' : 'wl-validation'}>
                            {row.validation}
                          </span>
                        </td>
                        <td data-label="Итог">
                          <span className={row.blocked ? 'wl-tag wl-tag-danger' : 'wl-tag wl-tag-good'}>
                            <span className="wl-tag-dot" aria-hidden="true" />
                            {row.result}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="wl-console-foot">
                <span>
                  <Check size={13} strokeWidth={2} aria-hidden="true" /> 3 проверки пройдены
                </span>
                <span className="wl-console-foot-danger">
                  <X size={13} strokeWidth={2} aria-hidden="true" /> 1 действие заблокировано
                </span>
                <span className="wl-console-foot-muted">0 записей в CRM без валидации</span>
              </div>
            </Reveal>
          </div>
        </section>

        <section id="waitlist" className="wl-section wl-section-waitlist" aria-labelledby="wl-waitlist-title">
          <div className="wl-container">
            <Reveal className="wl-cta-card">
              <div className="wl-cta-copy">
                <p className="wl-eyebrow">
                  <span className="wl-eyebrow-index">03</span>
                  <span>Закрытый пилот</span>
                </p>
                <h2 id="wl-waitlist-title" className="wl-h2">
                  Забронировать место
                  <br />
                  <span className="wl-text-gradient">в закрытом пилоте</span>
                </h2>
                <p className="wl-cta-lead">
                  Отбираем 10 компаний (клиники, салоны, B2B-услуги), кому внедрим систему
                  под ключ по себестоимости в обмен на развёрнутый кейс.
                </p>

                <ul className="wl-cta-points">
                  <li>
                    <span className="wl-list-icon wl-list-icon-blue" aria-hidden="true">
                      <Check size={13} strokeWidth={2.4} />
                    </span>
                    Проверим нишу, сценарии и текущую CRM
                  </li>
                  <li>
                    <span className="wl-list-icon wl-list-icon-blue" aria-hidden="true">
                      <Check size={13} strokeWidth={2.4} />
                    </span>
                    Соберём контур контроля под ваш прайс
                  </li>
                  <li>
                    <span className="wl-list-icon wl-list-icon-blue" aria-hidden="true">
                      <Check size={13} strokeWidth={2.4} />
                    </span>
                    Покажем логи до первой записи в CRM
                  </li>
                </ul>

                <div className="wl-places">
                  <div className="wl-places-head">
                    <span>Свободно мест в пилоте</span>
                    <strong>
                      7<span> / 10</span>
                    </strong>
                  </div>
                  <div
                    className="wl-place-meter"
                    role="img"
                    aria-label="Занято 3 из 10 мест, свободно 7"
                  >
                    {Array.from({ length: 10 }, (_, index) => (
                      <span
                        key={index}
                        className={index < 7 ? 'wl-place wl-place-free' : 'wl-place wl-place-taken'}
                      />
                    ))}
                  </div>
                  <p className="wl-places-note">
                    <Clock3 size={13} strokeWidth={1.8} aria-hidden="true" />
                    Отвечаем в Telegram в течение 24 часов
                  </p>
                </div>
              </div>

              <div className="wl-cta-form">
                <WaitlistForm crmOptions={CRM_OPTIONS} />
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="wl-footer">
        <div className="wl-container wl-footer-inner">
          <div className="wl-footer-brand">
            <span className="wl-brand-word">
              getmono<span className="wl-brand-dot">.site</span>
            </span>
          </div>

          <nav className="wl-footer-nav" aria-label="Подвал">
            <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer">
              Telegram
            </a>
            <Link href="/privacy">Конфиденциальность</Link>
            <Link href="/terms">Условия</Link>
          </nav>

          <p className="wl-copyright">
            © 2026 getmono.site — Deterministic AI Infrastructure for Business.
          </p>
        </div>
      </footer>
    </div>
  );
}
