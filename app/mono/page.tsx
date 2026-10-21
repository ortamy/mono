import type { Metadata } from 'next';
import UnifiedHeader from '@/components/navigation/unified-header';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import { buildMetadata } from '@/lib/meta';

export const metadata: Metadata = buildMetadata({ title: 'Карточки WB и Ozon | mono', description: 'Продающие карточки и визуальные воронки для Wildberries и Ozon.', path: '/mono' });

export default function MonoPage() {
  return <main id="main-content">
    <UnifiedHeader section="e-commerce" variant="dark" requestHref="/contact" requestLabel="Обсудить проект" />
    <section className="page-hero">
      <p className="eyebrow">/ E-COMMERCE</p>
      <h1>Карточки,
        <span>которые продают.</span></h1>
      <p className="page-sub">
        Обложки, воронки и визуальный язык для WB и Ozon. Дизайн, который помогает покупателю выбрать ваш продукт.
      </p>
      <div className="hero-actions">
        <a className="button button-light" href="/contact">Обсудить задачу <span className="arrow">↗</span></a>
        <a className="button button-ghost" href="#services">Что входит <span className="arrow">↓</span></a>
      </div>
    </section>
    <section className="section services" id="services">
      <Reveal>
        <div className="section-heading">
          <p className="eyebrow">/ ЧТО ДЕЛАЕМ</p>
          <h2>Визуал,
            <em>который работает.</em></h2>
        </div>
      </Reveal>
      <div className="mx-auto max-w-[1100px] px-5 sm:px-8 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Reveal>
            <article className="service-card">
              <span className="card-number">01</span>
              <h3>Обложка</h3>
              <p>Первое впечатление, которое останавливает скролл и ведёт к покупке.</p>
            </article>
          </Reveal>
          <Reveal>
            <article className="service-card">
              <span className="card-number">02</span>
              <h3>Воронка из 8 слайдов</h3>
              <p>Последовательная история продукта: от внимания до уверенного решения.</p>
            </article>
          </Reveal>
          <Reveal>
            <article className="service-card">
              <span className="card-number">03</span>
              <h3>A/B-тесты</h3>
              <p>Проверяем гипотезы и находим визуальную подачу, которая даёт больше кликов.</p>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
    <section className="contact section-line">
      <div className="contact-main">
        <p className="eyebrow">/ НАЧНЁМ?</p>
        <h2>Сделаем карточки
          <em>сильнее.</em></h2>
        <p>Пришлите ссылку на товар или расскажите о задаче.</p>
        <a className="button button-light" href="/contact">Обсудить проект <span className="arrow">↗</span></a>
      </div>
    </section>
    <SiteFooter />
  </main>;
}