'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, MessageSquare, Upload } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, Eyebrow } from './ui';
import { CopyButton } from './copy-button';
import { buildInstallSnippet } from '@/lib/dashboard-mock';
import { currentSnapshot, regenerateApiKey, saveAccount } from '@/lib/accounts/browser';
import {
  FREE_DIALOGS,
  maskApiKey,
  nextOnboardingStep,
  type Account,
  type OnboardingState,
} from '@/lib/accounts/types';

/**
 * Онбординг после регистрации: три шага, без которых виджет не работает.
 *
 * Шаг 1 — название клиники (попадает в приветствие консьержа).
 * Шаг 2 — база знаний (текст, на который опирается агент).
 * Шаг 3 — скрипт установки с уже подставленным ключом.
 *
 * Прогресс хранится флагами в аккаунте (`onboarding.clinicName/knowledge/snippet`),
 * поэтому клиент может вернуться на любой шаг, не теряя предыдущие.
 * Работает и в серверном режиме, и в мок-режиме — разницу скрывает
 * lib/accounts/browser.ts.
 */

const MAX_KNOWLEDGE = 200_000;
const MAX_CLINIC_NAME = 120;

const STEP_ORDER: (keyof OnboardingState)[] = ['clinicName', 'knowledge', 'snippet'];

const STEP_TITLES: Record<keyof OnboardingState, string> = {
  clinicName: 'Название клиники',
  knowledge: 'База знаний',
  snippet: 'Скрипт на сайт',
};

interface OnboardingFlowProps {
  /** Вызывается, когда все три шага пройдены. */
  onComplete: () => void;
  /**
   * Необязательное закрытие без прохождения шагов: нужно, когда клиент открыл
   * мастер настройки повторно из меню и хочет просто вернуться в кабинет.
   */
  onClose?: () => void;
}

export function OnboardingFlow({ onComplete, onClose }: OnboardingFlowProps) {
  const [account, setAccount] = useState<Account | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [clinicName, setClinicName] = useState('');
  const [knowledge, setKnowledge] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Загрузка аккаунта: сразу переходим на первый непройденный шаг. */
  useEffect(() => {
    let cancelled = false;

    currentSnapshot()
      .then((snapshot) => {
        if (cancelled) return;
        const next = snapshot?.account ?? null;
        setAccount(next);
        if (next) {
          setClinicName(next.clinicName || '');
          setKnowledge(next.knowledge || '');
          const pending = nextOnboardingStep(next.onboarding);
          setStepIndex(pending === 0 ? STEP_ORDER.length - 1 : pending - 1);
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Не удалось загрузить аккаунт. Обновите страницу.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const applyAccount = useCallback((next: Account) => setAccount(next), []);

  /** Шаг 1: сохранить название и перейти дальше. */
  async function submitClinicName() {
    const value = clinicName.trim();
    if (!value) {
      setError('Введите название клиники — оно попадёт в приветствие консьержа.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const snapshot = await saveAccount({ clinicName: value });
      if (snapshot.account) applyAccount(snapshot.account);
      setStepIndex(1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить название.');
    } finally {
      setSaving(false);
    }
  }

  /** Шаг 2: сохранить базу знаний. */
  async function submitKnowledge() {
    const value = knowledge.trim();
    if (!value) {
      setError('Вставьте текст базы знаний — без него консьерж не сможет отвечать.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const snapshot = await saveAccount({ knowledge: value });
      if (snapshot.account) applyAccount(snapshot.account);
      setStepIndex(2);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить базу знаний.');
    } finally {
      setSaving(false);
    }
  }

  /** Шаг 3: отметить скрипт скопированным и закрыть онбординг. */
  async function finish() {
    setSaving(true);
    setError(null);
    try {
      await saveAccount({ onboarding: { snippet: true } });
      onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось завершить онбординг.');
    } finally {
      setSaving(false);
    }
  }

  /** Перевыпуск ключа прямо на шаге 3: скрипт и ключ обновляются вместе. */
  async function rotateKey() {
    setSaving(true);
    setError(null);
    try {
      const next = await regenerateApiKey();
      applyAccount(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось перевыпустить ключ.');
    } finally {
      setSaving(false);
    }
  }

  /** Чтение .txt/.md файла в базу знаний: у владельца клиники она уже есть файлом. */
  function readFile(file: File) {
    if (file.size > 2_000_000) {
      setError('Файл больше 2 МБ — вставьте нужную часть текста вручную.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '').slice(0, MAX_KNOWLEDGE);
      setKnowledge(text);
      setError(null);
    };
    reader.onerror = () => setError('Не удалось прочитать файл.');
    reader.readAsText(file);
  }

  const completed = account ? STEP_ORDER.filter((key) => account.onboarding[key]).length : 0;
  const progress = Math.round((completed / STEP_ORDER.length) * 100);
  const snippet = account ? buildInstallSnippet(account.apiKey) : '';

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-agentos-bg">
      <div className="mx-auto w-full max-w-[680px] px-5 py-10 sm:py-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
            Настройка кабинета
          </p>
          <p className="text-[12px] tabular-nums text-agentos-muted">
            Шаг {Math.min(stepIndex + 1, STEP_ORDER.length)} из {STEP_ORDER.length}
          </p>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 items-center rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              Вернуться в кабинет
            </button>
          )}
        </div>

        {/* Прогресс: заполняется по фактически пройденным шагам, а не по номеру экрана. */}
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={STEP_ORDER.length}
          aria-valuenow={completed}
          aria-label="Прогресс настройки"
          className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-agentos-soft"
        >
          <div
            className="h-full rounded-full bg-agentos-ink transition-[width] duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>

        <ol className="mt-4 flex flex-wrap gap-2">
          {STEP_ORDER.map((key, index) => {
            const done = Boolean(account?.onboarding[key]);
            const current = index === stepIndex;

            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => setStepIndex(index)}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-control border px-2.5 text-[12px] font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg',
                    current
                      ? 'border-agentos-ink bg-agentos-ink text-white'
                      : done
                        ? 'border-agentos-line bg-agentos-card text-agentos-upText'
                        : 'border-agentos-line bg-agentos-card text-agentos-muted hover:text-agentos-ink',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-[16px] w-[16px] items-center justify-center rounded-full text-[9px] font-semibold tabular-nums',
                      current ? 'bg-white/20 text-white' : 'bg-agentos-soft text-agentos-graphite',
                    )}
                    aria-hidden="true"
                  >
                    {done ? <Check size={10} strokeWidth={3} /> : index + 1}
                  </span>
                  {STEP_TITLES[key]}
                </button>
              </li>
            );
          })}
        </ol>

        <Card className="mt-5">
          {loading ? (
            <div className="px-5 py-16 text-center text-[13px] text-agentos-muted">Загружаем аккаунт…</div>
          ) : !account ? (
            <div className="px-5 py-12 text-center">
              <p className="text-[14px] font-medium text-agentos-ink">Сессия не найдена</p>
              <p className="mt-1.5 text-[13px] text-agentos-muted">
                Войдите в кабинет заново — настройка продолжится с того же шага.
              </p>
            </div>
          ) : (
            <>
              {stepIndex === 0 && (
                <div className="px-5 py-6 sm:px-7">
                  <Eyebrow>Шаг 1</Eyebrow>
                  <h2 className="mt-1.5 text-[20px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    Как называется клиника?
                  </h2>
                  <p className="mt-2 max-w-[520px] text-[13px] leading-[1.6] text-agentos-muted">
                    Название попадёт в приветствие консьержа, поэтому пишите так, как клиника
                    представляется пациентам.
                  </p>

                  <label htmlFor="onboarding-clinic" className="mt-5 block text-[12px] font-medium text-agentos-graphite">
                    Название
                  </label>
                  <input
                    id="onboarding-clinic"
                    type="text"
                    value={clinicName}
                    maxLength={MAX_CLINIC_NAME}
                    onChange={(event) => setClinicName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') submitClinicName();
                    }}
                    placeholder="Например: Dental House"
                    className="mt-1.5 h-11 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-[14px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink focus-visible:ring-2 focus-visible:ring-agentos-ink/20"
                  />
                  <p className="mt-2 text-[11px] text-agentos-subtle">
                    Пример ответа: «Здравствуйте! Меня зовут {clinicName.trim() || 'клиника'} — я
                    AI-консьерж. Чем помочь?»
                  </p>

                  <div className="mt-6 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={submitClinicName}
                      disabled={saving}
                      className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                    >
                      {saving ? 'Сохраняем…' : 'Продолжить'}
                    </button>
                  </div>
                </div>
              )}

              {stepIndex === 1 && (
                <div className="px-5 py-6 sm:px-7">
                  <Eyebrow>Шаг 2</Eyebrow>
                  <h2 className="mt-1.5 text-[20px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    Загрузите базу знаний
                  </h2>
                  <p className="mt-2 max-w-[520px] text-[13px] leading-[1.6] text-agentos-muted">
                    Услуги, цены, режим работы, адрес и правила записи. Агент отвечает только по
                    этому тексту — чем конкретнее, тем меньше выдумок.
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".txt,.md,text/plain,text/markdown"
                      className="sr-only"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) readFile(file);
                        event.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                    >
                      <Upload size={14} strokeWidth={1.8} aria-hidden="true" />
                      Загрузить .txt или .md
                    </button>
                    <span className="text-[11px] text-agentos-subtle">или вставьте текст ниже</span>
                  </div>

                  <label htmlFor="onboarding-knowledge" className="sr-only">
                    База знаний
                  </label>
                  <textarea
                    id="onboarding-knowledge"
                    value={knowledge}
                    maxLength={MAX_KNOWLEDGE}
                    onChange={(event) => setKnowledge(event.target.value)}
                    rows={10}
                    placeholder={'Например:\nУслуги и цены\n— Чистка зубов — от 100 GEL\n— Имплантация — от 800 GEL\n\nРежим работы\nЕжедневно с 10:00 до 20:00.'}
                    className="mt-3 w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-3 text-[13px] leading-[1.6] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink focus-visible:ring-2 focus-visible:ring-agentos-ink/20"
                  />
                  <p className="mt-1.5 text-right text-[11px] tabular-nums text-agentos-subtle">
                    {knowledge.length.toLocaleString('ru-RU')} / {MAX_KNOWLEDGE.toLocaleString('ru-RU')}{' '}
                    символов
                  </p>

                  <div className="mt-5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStepIndex(0)}
                      className="inline-flex h-10 items-center gap-1 rounded-control px-2 text-[13px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <ChevronLeft size={14} strokeWidth={2} aria-hidden="true" />
                      Назад
                    </button>
                    <button
                      type="button"
                      onClick={submitKnowledge}
                      disabled={saving}
                      className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                    >
                      {saving ? 'Сохраняем…' : 'Продолжить'}
                    </button>
                  </div>
                </div>
              )}

              {stepIndex === 2 && (
                <div className="px-5 py-6 sm:px-7">
                  <Eyebrow>Шаг 3</Eyebrow>
                  <h2 className="mt-1.5 text-[20px] font-semibold tracking-[-0.4px] text-agentos-ink">
                    Скопируйте скрипт на сайт
                  </h2>
                  <p className="mt-2 max-w-[520px] text-[13px] leading-[1.6] text-agentos-muted">
                    Один тег перед закрывающим {'</body>'}. Ключ уже подставлен — он привязан к
                    вашей клинике и считает диалоги автоматически.
                  </p>

                  {/* Инверсная пара, иначе код наследует чёрный цвет на чёрной плашке
                      (text-agentos-bg/90 не компилируется — opacity на var()). */}
                  <div className="relative mt-4 rounded-[8px] bg-agentos-inverse py-3.5 pl-4 pr-12">
                    <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[12px] leading-[1.7] text-agentos-inverseInk">
                      <code>{snippet}</code>
                    </pre>
                    <CopyButton
                      iconOnly
                      variant="outline"
                      value={snippet}
                      label="Скопировать скрипт для установки"
                      className="absolute right-2 top-2"
                    />
                  </div>
                  <CopyButton block value={snippet} label="Скопировать скрипт для установки" className="mt-3" />

                  <div className="mt-5 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12px] font-medium text-agentos-ink">API-ключ</p>
                      <button
                        type="button"
                        onClick={rotateKey}
                        disabled={saving}
                        className="text-[11px] font-medium text-agentos-muted underline decoration-agentos-line underline-offset-2 transition-colors hover:text-agentos-ink hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        Перевыпустить
                      </button>
                    </div>
                    <code className="mt-1 block break-all font-mono text-[11.5px] text-agentos-graphite">
                      {maskApiKey(account.apiKey)}
                    </code>
                    <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-muted">
                      Ключ — пароль виджета. Если он попал в чужие руки, перевыпустите: старый
                      сразу перестанет работать.
                    </p>
                  </div>

                  <p className="mt-4 flex items-start gap-2 text-[12px] leading-[1.55] text-agentos-subtle">
                    <MessageSquare size={13} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      На бесплатном тарифе доступно {FREE_DIALOGS} диалогов. Счётчик и остаток
                      будут видны на вкладке «Обзор».
                    </span>
                  </p>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-agentos-line pt-5">
                    <button
                      type="button"
                      onClick={() => setStepIndex(1)}
                      className="inline-flex h-10 items-center gap-1 rounded-control px-2 text-[13px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      <ChevronLeft size={14} strokeWidth={2} aria-hidden="true" />
                      Назад
                    </button>
                    <button
                      type="button"
                      onClick={finish}
                      disabled={saving}
                      className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-5 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                    >
                      {saving ? 'Сохраняем…' : 'Скрипт скопирован — в кабинет'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-control border border-agentos-line bg-agentos-card px-3.5 py-2.5 text-[12px] text-agentos-down"
          >
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
