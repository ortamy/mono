/**
 * Динамическая OG-картинка 1200x630 — тёмная Vercel-карточка маркетплейса.
 *
 * Рендерится в PNG на сервере через satori (`next/og`), поэтому картинка всегда
 * в одном стиле с лендингом и не требует держать отдельный ассет в public/.
 *
 * Раньше здесь была белая карточка с ценами пакетов студии: в Telegram/WhatsApp
 * она открывалась как прайс на разработку и продавала старую студию, а не
 * каталог. Теперь это чёрная карточка с логотипом, заголовком каталога,
 * подзаголовком про найм агента и проверку видимости в ChatGPT и неоновым
 * акцентом (violet/cyan из дизайн-токенов `--mono-prism-*`).
 *
 * runtime = 'nodejs': хостинг Render — это обычный Node-сервер, а edge-рантайм
 * там не поддерживается (экспериментально и зависит от окружения). Node-версия
 * работает везде, где работает сам Next.
 *
 * Шрифт Inter не подключается файлом: satori умеет только встроенные системные
 * гарнитуры, а загрузка .ttf означала бы читать файл из node_modules в рантайме.
 * Поэтому fontFamily не указан — используется дефолтный sans.
 *
 * Цвета — литералами, а не var(--mono-*): satori не читает CSS-переменные. Значения
 * взяты из `components/ui/tokens.css`: `--mono-prism-violet`, `--mono-prism-cyan`
 * и инверсная пара фона/текста.
 */
import { ImageResponse } from 'next/og';

export const runtime = 'nodejs';

// Картинка постоянная (никаких данных из запроса), поэтому помечаем роут
// статическим: в статическом экспорте на GitHub Pages без этой директивы Next
// валит сборку, а в серверном режиме роут кэшируется на этапе сборки вместо
// повторного рендера на каждый запрос краулера.
export const dynamic = 'force-static';

/** Палитра карточки: инверсный фон, призматический акцент, приглушённый текст. */
const INK = '#FAFAFA';
const BG = '#0A0A0A';
const MUTED = '#A1A1AA';
const LINE = 'rgba(255, 255, 255, 0.14)';
const VIOLET = '#8B5CF6';
const CYAN = '#22D3EE';

/** Три роли каталога — факты о продукте, а не обещания. */
const ROLES = ['Аудит', 'Продажи', 'Поддержка'];

export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
          background: BG,
          padding: '64px 72px',
        }}
      >
        {/* Неоновая подсветка: два радиальных пятна по углам. Радиусы, а не blur:
            filter satori не поддерживает. Фиолетовое пятно сдвинуто за верхний
            правый угол, чтобы не подсвечивать фон под пилюлей адреса — иначе
            бирюзовый текст терял контраст. */}
        <div
          style={{
            position: 'absolute',
            top: -340,
            right: -200,
            width: 620,
            height: 620,
            display: 'flex',
            borderRadius: 9999,
            background: 'radial-gradient(circle, rgba(139, 92, 246, 0.5) 0%, rgba(139, 92, 246, 0) 70%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: -260,
            left: -160,
            width: 640,
            height: 640,
            display: 'flex',
            borderRadius: 9999,
            background: 'radial-gradient(circle, rgba(34, 211, 238, 0.32) 0%, rgba(34, 211, 238, 0) 70%)',
          }}
        />

        {/* Шапка: логотип слева, адрес сайта справа. */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 56,
                height: 56,
                marginRight: 18,
                borderRadius: 16,
                border: `1px solid ${LINE}`,
                background: 'rgba(255, 255, 255, 0.04)',
              }}
            >
              <div style={{ display: 'flex', width: 12, height: 12, borderRadius: 9999, background: VIOLET }} />
            </div>
            <div style={{ display: 'flex', fontSize: 42, fontWeight: 700, color: INK, letterSpacing: '-1.5px' }}>
              mono.
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 20px',
              borderRadius: 9999,
              border: '1px solid rgba(34, 211, 238, 0.35)',
              background: 'rgba(34, 211, 238, 0.08)',
            }}
          >
            <div
              style={{ display: 'flex', width: 9, height: 9, marginRight: 12, borderRadius: 9999, background: CYAN }}
            />
            <div style={{ display: 'flex', fontSize: 24, color: CYAN, letterSpacing: '0.02em' }}>
              getmono.site
            </div>
          </div>
        </div>

        {/* Заголовок и подзаголовок. */}
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', paddingBottom: 8 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 22,
              fontWeight: 600,
              color: VIOLET,
              letterSpacing: '0.12em',
              marginBottom: 20,
            }}
          >
            МАРКЕТПЛЕЙС AI-АГЕНТОВ
          </div>

          <div style={{ display: 'flex', fontSize: 96, fontWeight: 800, letterSpacing: '-3px', lineHeight: 1.05 }}>
            <span style={{ color: INK }}>Каталог&nbsp;</span>
            <span style={{ color: VIOLET }}>AI-агентов</span>
          </div>

          {/* Ширина 1040, а не 900: подзаголовок должен влезть в одну строку.
              При 900 «ChatGPT» уезжал на вторую строку сиротой. */}
          <div
            style={{
              display: 'flex',
              maxWidth: 1040,
              marginTop: 22,
              fontSize: 34,
              lineHeight: 1.35,
              color: MUTED,
            }}
          >
            Наймите специалиста или проверьте видимость в ChatGPT
          </div>
        </div>

        {/* Подвал: роли каталога и неоновая линия. */}
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
          <div
            style={{
              display: 'flex',
              width: '100%',
              height: 4,
              marginBottom: 26,
              borderRadius: 9999,
              background: `linear-gradient(90deg, ${VIOLET} 0%, ${CYAN} 55%, rgba(255, 255, 255, 0.06) 100%)`,
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              {ROLES.map((role, index) => (
                <div
                  key={role}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    marginRight: index === ROLES.length - 1 ? 0 : 14,
                    padding: '10px 20px',
                    borderRadius: 9999,
                    border: `1px solid ${LINE}`,
                    background: 'rgba(255, 255, 255, 0.04)',
                    fontSize: 24,
                    color: INK,
                  }}
                >
                  {role}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', fontSize: 22, color: MUTED, letterSpacing: '0.02em' }}>
              Agent OS · запуск 24/7
            </div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
