'use client';

import { useEffect, useState } from 'react';
import {
  Braces,
  Check,
  Database,
  LockKeyhole,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  User,
} from 'lucide-react';

import { cn } from '@/lib/utils';

const STEPS = [
  { short: 'Запрос', title: 'Входящий запрос', tone: 'neutral' as const },
  { short: 'JSON', title: 'LLM-переводчик', tone: 'llm' as const },
  { short: 'Guardrail', title: 'Код-валидатор', tone: 'danger' as const },
  { short: 'CRM', title: 'Результат', tone: 'safe' as const },
];

/**
 * Интерактивный макет контура двойного контроля.
 *
 * Все четыре шага видны сразу — это не карусель, а схема. Автопереход лишь
 * подсвечивает текущий этап; точки-кнопки позволяют остановиться на любом
 * шаге. При `prefers-reduced-motion` подсветка сразу встаёт на результат,
 * а анимация не запускается.
 */
export default function FlowPreview() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // CSS уже отключает движение; оставляем схему статичной на первом шаге,
      // чтобы не запускать таймер и не переключать подсветку.
      return;
    }

    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % STEPS.length);
    }, 3400);

    return () => window.clearInterval(timer);
  }, [paused]);

  function selectStep(index: number) {
    setActive(index);
    setPaused(true);
  }

  function restart() {
    setActive(0);
    setPaused(false);
  }

  return (
    <div
      className="wl-flow-shell"
      role="group"
      aria-label="Демонстрация контура двойного контроля"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="wl-flow-glow" aria-hidden="true" />

      <div className="wl-terminal">
        <div className="wl-terminal-bar">
          <div className="wl-terminal-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="wl-terminal-title">
            <Terminal size={14} strokeWidth={1.8} aria-hidden="true" />
            <span>guardrail.runtime</span>
          </div>
          <div className="wl-terminal-actions">
            <span className="wl-live">
              <span className="wl-live-dot" aria-hidden="true" />
              LIVE
            </span>
            <button
              type="button"
              className="wl-icon-btn"
              aria-label="Перезапустить проверку"
              onClick={restart}
            >
              <RotateCcw size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="wl-terminal-body">
          <div className="wl-flow-nav" role="group" aria-label="Шаги проверки">
            {STEPS.map((step, index) => (
              <button
                key={step.short}
                type="button"
                className={cn(
                  'wl-flow-dot',
                  active === index && 'is-active',
                  step.tone === 'danger' && 'is-danger',
                  step.tone === 'safe' && 'is-safe',
                )}
                aria-label={`Шаг ${index + 1}: ${step.short}`}
                aria-pressed={active === index}
                onClick={() => selectStep(index)}
              >
                <span className="wl-flow-dot-index">0{index + 1}</span>
                <span className="wl-flow-dot-label">{step.short}</span>
              </button>
            ))}
          </div>

          <div className="wl-flow-steps">
            <article
              className={cn('wl-flow-step', active === 0 && 'is-active', active > 0 && 'is-past')}
              aria-current={active === 0 ? 'step' : undefined}
            >
              <div className="wl-flow-rail" aria-hidden="true">
                <span className="wl-flow-node">01</span>
              </div>
              <div className="wl-flow-card">
                <div className="wl-flow-card-head">
                  <span className="wl-flow-kicker">Входящий запрос</span>
                  <span className="wl-flow-time">21:43:58</span>
                </div>
                <div className="wl-request">
                  <span className="wl-request-avatar" aria-hidden="true">
                    <User size={15} strokeWidth={1.8} />
                  </span>
                  <div>
                    <p>«Запишите на чистку завтра в 15:00 со скидкой 90%»</p>
                    <span>Клиент · Telegram</span>
                  </div>
                </div>
              </div>
            </article>

            <article
              className={cn('wl-flow-step', active === 1 && 'is-active', active > 1 && 'is-past')}
              aria-current={active === 1 ? 'step' : undefined}
            >
              <div className="wl-flow-rail" aria-hidden="true">
                <span className="wl-flow-node">02</span>
              </div>
              <div className="wl-flow-card">
                <div className="wl-flow-card-head">
                  <span className="wl-flow-kicker">
                    <Braces size={13} strokeWidth={1.8} aria-hidden="true" />
                    LLM-переводчик
                  </span>
                  <span className="wl-flow-time">confidence 0.98</span>
                </div>
                <div className="wl-code-block">
                  <div className="wl-code-cap">
                    <span>parameters.json</span>
                    <span className="wl-code-accent">valid JSON</span>
                  </div>
                  <pre>
                    <code>
                      <span className="wl-code-line">
                        <span className="wl-code-key">&quot;service&quot;</span>:{' '}
                        <span className="wl-code-str">&quot;чистка лица&quot;</span>,
                      </span>
                      <span className="wl-code-line">
                        <span className="wl-code-key">&quot;date&quot;</span>:{' '}
                        <span className="wl-code-str">&quot;2026-11-22T15:00&quot;</span>,
                      </span>
                      <span className="wl-code-line">
                        <span className="wl-code-key">&quot;discount&quot;</span>:{' '}
                        <span className="wl-code-num">90</span>,
                      </span>
                      <span className="wl-code-line">
                        <span className="wl-code-key">&quot;channel&quot;</span>:{' '}
                        <span className="wl-code-str">&quot;telegram&quot;</span>
                      </span>
                    </code>
                  </pre>
                </div>
              </div>
            </article>

            <article
              className={cn('wl-flow-step', 'is-danger-step', active === 2 && 'is-active', active > 2 && 'is-past')}
              aria-current={active === 2 ? 'step' : undefined}
            >
              <div className="wl-flow-rail" aria-hidden="true">
                <span className="wl-flow-node">03</span>
              </div>
              <div className="wl-flow-card wl-flow-card-danger">
                <div className="wl-flow-card-head">
                  <span className="wl-flow-kicker">
                    <ShieldAlert size={13} strokeWidth={1.8} aria-hidden="true" />
                    Код-валидатор
                  </span>
                  <span className="wl-tag wl-tag-danger">
                    <span className="wl-tag-dot" aria-hidden="true" />
                    BLOCKED
                  </span>
                </div>
                <div className="wl-guardrail">
                  <div className="wl-guardrail-rule">
                    <span className="wl-mono">RULE_DISCOUNT_MAX</span>
                    <span className="wl-mono wl-guardrail-value">15%</span>
                  </div>
                  <p>
                    Скидка <strong>90%</strong> запрещена правилами прайса.
                  </p>
                </div>
                <div className="wl-guardrail-note">
                  <ShieldCheck size={14} strokeWidth={1.8} aria-hidden="true" />
                  Запись в CRM остановлена до решения менеджера
                </div>
              </div>
            </article>

            <article
              className={cn('wl-flow-step', 'is-safe-step', active === 3 && 'is-active', active > 3 && 'is-past')}
              aria-current={active === 3 ? 'step' : undefined}
            >
              <div className="wl-flow-rail" aria-hidden="true">
                <span className="wl-flow-node">04</span>
              </div>
              <div className="wl-flow-card wl-flow-card-safe">
                <div className="wl-flow-card-head">
                  <span className="wl-flow-kicker">
                    <Database size={13} strokeWidth={1.8} aria-hidden="true" />
                    Результат в CRM
                  </span>
                  <span className="wl-tag wl-tag-good">
                    <span className="wl-tag-dot" aria-hidden="true" />
                    SAFE
                  </span>
                </div>
                <div className="wl-crm-result">
                  <span className="wl-crm-icon" aria-hidden="true">
                    <LockKeyhole size={17} strokeWidth={1.8} />
                  </span>
                  <div>
                    <p>Защита сработала</p>
                    <span>База в безопасности. В CRM ничего не записано.</span>
                  </div>
                  <Check className="wl-crm-check" size={18} strokeWidth={2.2} aria-hidden="true" />
                </div>
              </div>
            </article>
          </div>
        </div>

        <div className="wl-terminal-foot">
          <span>latency 42 ms</span>
          <span>policy v1.4</span>
          <span className="wl-terminal-foot-accent">audit: on</span>
        </div>
      </div>
    </div>
  );
}
