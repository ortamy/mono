import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import Reveal from '@/components/reveal';
import { buildMetadata } from '@/lib/meta';
import { TELEGRAM } from '@/lib/header-nav';

// Раньше у /about не было своего metadata: страница получала дефолтный title
// корневого layout и делила его с /developer. Теперь у каждой свой.
export const metadata = buildMetadata({
  title: 'О студии mono. — AI-агенты, голосовой AI и сайты',
  description:
    'Студия AI-разработки: проектируем и внедряем AI-агентов, голосовых администраторов и сайты, которые считаются в метриках.',
  path: '/about',
  languages: { ru: '/about', en: '/en/about' },
});

const PRINCIPLES = [
  { num: '01', title: 'Понятная задача', desc: 'Сначала разбираюсь в продукте, конкуренции и аудитории — затем берусь за дизайн.' },
  { num: '02', title: 'Быстрые итерации', desc: 'Показываю промежуточные варианты и корректирую их по вашей обратной связи.' },
  { num: '03', title: 'Правки включены', desc: 'Довожу результат до точного соответствия задаче без доплат за мелочи.' },
  { num: '04', title: 'Честные сроки', desc: 'Называю реалистичные дедлайны и держу их — предсказуемость важнее громких обещаний.' },
];

export default function AboutPage() {
  return (
    <>
      <main id="main-content">
      <SiteHeader />

      <section className="page-hero about-hero">
        <p className="eyebrow">/ Обо мне</p>
        <h1>Дизайн — это<br /><span>не украшение.</span></h1>
        <p className="page-sub">Я соединяю насмотренность, маркетинг и внимание к деталям, чтобы каждая работа решала конкретную задачу: привлекала внимание, объясняла продукт и вела к покупке.</p>
      </section>

      <section className="page-cards">
        <Reveal>
          <div className="section-heading">
            <p className="eyebrow">/ Принципы</p>
            <h2>Как я работаю.</h2>
          </div>
        </Reveal>
        <div className="mx-auto max-w-[1100px] px-5 sm:px-8 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PRINCIPLES.map((p) => (
              <Reveal key={p.num}>
                <div className="mini-card">
                  <span className="card-number">{p.num}</span>
                  <h3>{p.title}</h3>
                  <p>{p.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
        <Reveal>
          <div className="tools-line">
            <p className="eyebrow">/ Инструменты</p>
            <div className="tags"><span>Figma</span><span>Маркетплейсы</span><span>Инфографика</span><span>Нейросети</span><span>Прототипирование</span><span>А/Б-тесты</span></div>
          </div>
        </Reveal>
      </section>

      <section className="cta-strip">
        <Reveal><h2>Хотите работать вместе?</h2></Reveal>
        <Reveal><a className="button button-light" href={TELEGRAM} target="_blank" rel="noreferrer">Связаться <span className="arrow">↗</span></a></Reveal>
      </section>

      </main>
      <SiteFooter />
    </>
  );
}