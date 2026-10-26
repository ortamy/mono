'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Eye, EyeOff, LogOut, RefreshCw } from 'lucide-react';
import { CopyButton } from './copy-button';
import { Card, Eyebrow } from './ui';
import { regenerateApiKey, saveAccount, signOut } from '@/lib/accounts/browser';
import { FREE_DIALOGS, maskApiKey, type Account } from '@/lib/accounts/types';
import {
  MAX_QUICK_REPLIES,
  MAX_QUICK_REPLY_LENGTH,
  MAX_WELCOME_MESSAGE,
  WIDGET_LANGS,
  isHexColor,
  normalizeAvatarUrl,
  widgetAppearanceOf,
  type WidgetAppearance,
  type WidgetLang,
  type WidgetTheme,
} from '@/lib/widget-config';

const SUPPORT_URL = 'https://t.me/mono_supporty';

const LANG_LABELS: Record<WidgetLang, string> = {
  ru: 'Русский',
  ka: 'ქართული (грузинский)',
  en: 'English',
};

/** `<input type="color">` принимает только полный #rrggbb, а руками можно ввести #fff. */
function expandHex(value: string): string {
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value
      .slice(1)
      .split('')
      .map((char) => char + char)
      .join('')}`;
  }
  return isHexColor(value) ? value : '#000000';
}

/** Белый или почти чёрный текст поверх primaryColor — по яркости фона. */
function contrastOn(hex: string): string {
  const full = expandHex(hex).slice(1);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  // Коэффициенты sRGB: зелёный весит больше остальных каналов.
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.6 ? '#0a0a0a' : '#ffffff';
}

interface SettingsPanelProps {
  account: Account | null;
  /** Обновить снимок аккаунта после сохранения. */
  onSaved: () => void | Promise<unknown>;
}

/**
 * Настройки аккаунта: профиль клиники, домен, выключатель виджета и ключ.
 *
 * Всё сохраняется в аккаунт (`saveAccount`), а не в состояние компонента:
 * иначе после перезагрузки страницы владелец клиники видел бы старые значения
 * и не понимал, применились ли изменения на сайте.
 */
export function SettingsPanel({ account, onSaved }: SettingsPanelProps) {
  const router = useRouter();

  const [clinicName, setClinicName] = useState(account?.clinicName ?? '');
  const [domain, setDomain] = useState(account?.domain ?? '');
  const [widgetEnabled, setWidgetEnabled] = useState(account?.widgetEnabled ?? true);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [confirmingKey, setConfirmingKey] = useState(false);

  // Оформление виджета. Панель пересоздаётся по key={account.id}, поэтому
  // состояние инициализируется аккаунтом один раз, а не на каждом рендере.
  const [widget, setWidget] = useState<WidgetAppearance>(() =>
    widgetAppearanceOf(account?.widget, account?.clinicName),
  );
  const [savedWidget, setSavedWidget] = useState<WidgetAppearance>(() =>
    widgetAppearanceOf(account?.widget, account?.clinicName),
  );
  const [newReply, setNewReply] = useState('');
  const widgetDirty = JSON.stringify(widget) !== JSON.stringify(savedWidget);

  const apiKey = account?.apiKey ?? '';
  const avatarPreview = normalizeAvatarUrl(widget.avatarUrl.trim());
  const previewInitial = (account?.clinicName?.trim() || 'M').slice(0, 1).toUpperCase();

  function updateTheme(key: keyof WidgetTheme, value: string) {
    setWidget((current) => ({ ...current, theme: { ...current.theme, [key]: value } }));
  }

  function updateQuickReply(index: number, value: string) {
    setWidget((current) => {
      const quickReplies = [...current.quickReplies];
      quickReplies[index] = value;
      return { ...current, quickReplies };
    });
  }

  function removeQuickReply(index: number) {
    setWidget((current) => ({
      ...current,
      quickReplies: current.quickReplies.filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function addQuickReply() {
    const text = newReply.trim().slice(0, MAX_QUICK_REPLY_LENGTH);
    if (!text || widget.quickReplies.length >= MAX_QUICK_REPLIES) return;
    if (widget.quickReplies.some((item) => item.toLowerCase() === text.toLowerCase())) {
      setNewReply('');
      return;
    }
    setWidget((current) => ({ ...current, quickReplies: [...current.quickReplies, text] }));
    setNewReply('');
  }

  /**
   * Сохранение оформления. Проверяем то, что пользователь мог ввести руками
   * (hex и URL): иначе сервер молча подставит умолчание, и правка «не применится».
   * Пустое приветствие не сохраняем — виджет останется без первого сообщения.
   */
  async function saveWidget() {
    const colors: [string, string][] = [
      ['Основной цвет', widget.theme.primaryColor],
      ['Фон', widget.theme.bgColor],
      ['Текст', widget.theme.textColor],
    ];
    const badColor = colors.find(([, value]) => !isHexColor(value));
    if (badColor) {
      setNotice({ tone: 'error', text: `${badColor[0]}: нужен цвет в формате #RRGGBB.` });
      return;
    }

    const avatar = widget.avatarUrl.trim();
    if (avatar && normalizeAvatarUrl(avatar) !== avatar) {
      setNotice({
        tone: 'error',
        text: 'Логотип: ссылка http(s):// или путь от корня сайта, например /logo.png.',
      });
      return;
    }

    if (!widget.welcomeMessage.trim()) {
      setNotice({ tone: 'error', text: 'Приветствие не может быть пустым.' });
      return;
    }

    const normalized = widgetAppearanceOf(
      {
        ...widget,
        avatarUrl: avatar,
        welcomeMessage: widget.welcomeMessage.trim(),
      },
      account?.clinicName,
    );

    setWidget(normalized);
    const saved = await persist({ widget: normalized }, 'Оформление виджета сохранено.');
    if (saved) setSavedWidget(normalized);
  }

  async function persist(patch: Parameters<typeof saveAccount>[0], success: string): Promise<boolean> {
    setSaving(true);
    setNotice(null);
    try {
      await saveAccount(patch);
      await onSaved();
      setNotice({ tone: 'ok', text: success });
      return true;
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Не удалось сохранить изменения.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerateKey() {
    setConfirmingKey(false);
    setSaving(true);
    setNotice(null);
    try {
      await regenerateApiKey();
      await onSaved();
      setNotice({ tone: 'ok', text: 'Ключ перевыпущен — старый больше не работает.' });
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : 'Не удалось перевыпустить ключ.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    router.replace('/login');
  }

  return (
    <div className="space-y-3">
      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Профиль</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Клиника и домен</h2>
          <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
            Название попадает в приветствие консьержа, домен ограничивает, откуда виджет принимает запросы.
          </p>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="settings-clinic" className="block text-[12px] font-medium text-agentos-graphite">
              Название клиники
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-clinic"
                type="text"
                value={clinicName}
                maxLength={120}
                onChange={(event) => setClinicName(event.target.value)}
                placeholder="Например: Dental House"
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || clinicName.trim() === (account?.clinicName ?? '')}
                onClick={() => persist({ clinicName: clinicName.trim() }, 'Название сохранено.')}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                Сохранить
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="settings-domain" className="block text-[12px] font-medium text-agentos-graphite">
              Домен сайта
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-domain"
                type="text"
                value={domain}
                maxLength={190}
                onChange={(event) => setDomain(event.target.value)}
                placeholder="clinic.example.com"
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || domain.trim() === (account?.domain ?? '')}
                onClick={() => persist({ domain }, 'Домен сохранён.')}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                Сохранить
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
              Пустое поле — виджет работает на любом сайте. Домен без https:// и пути.
            </p>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-agentos-ink">Виджет включён</p>
              <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">
                Выключение скрывает окно чата на сайте, ключ при этом остаётся действительным.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={widgetEnabled}
              aria-label="Включить виджет"
              disabled={saving}
              onClick={() => {
                const next = !widgetEnabled;
                setWidgetEnabled(next);
                void persist({ widgetEnabled: next }, next ? 'Виджет включён.' : 'Виджет выключен.');
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:opacity-60 ${
                widgetEnabled ? 'bg-agentos-ink' : 'bg-agentos-line'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  widgetEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                }`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Виджет</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            Цвета, логотип и тексты
          </h2>
          <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">
            White-label: виджет на сайте клиники берёт отсюда цвета, логотип, приветствие и кнопки.
            Сохранение применяется сразу после перезагрузки страницы с виджетом.
          </p>
        </div>

        <div className="space-y-5 px-5 py-4 sm:px-6">
          {/* Живой предпросмотр: клиент видит, что получат посетители, не уходя на демо. */}
          <div className="overflow-hidden rounded-[10px] border border-agentos-line">
            <div
              className="flex items-center gap-2.5 px-3.5 py-2.5"
              style={{
                backgroundColor: widget.theme.primaryColor,
                color: contrastOn(widget.theme.primaryColor),
              }}
            >
              {avatarPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarPreview}
                  alt=""
                  className="h-7 w-7 shrink-0 rounded-full bg-white/15 object-cover"
                />
              ) : (
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20 text-[11px] font-semibold"
                  aria-hidden="true"
                >
                  {previewInitial}
                </span>
              )}
              <span className="truncate text-[12px] font-medium">
                {account?.clinicName?.trim() || 'Ваша клиника'}
              </span>
              <span className="ml-auto text-[14px] leading-none opacity-70" aria-hidden="true">
                ×
              </span>
            </div>

            <div
              className="space-y-2.5 px-3.5 py-3.5"
              style={{ backgroundColor: widget.theme.bgColor, color: widget.theme.textColor }}
            >
              <p
                className="max-w-[88%] whitespace-pre-wrap rounded-[12px] rounded-tl-[4px] px-3 py-2 text-[12px] leading-[1.45]"
                style={{ backgroundColor: `${expandHex(widget.theme.textColor)}14` }}
              >
                {widget.welcomeMessage.trim() || 'Здесь появится приветствие консьержа.'}
              </p>

              {widget.quickReplies.filter((text) => text.trim()).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {widget.quickReplies
                    .filter((text) => text.trim())
                    .map((text, index) => (
                      <span
                        key={`${text}-${index}`}
                        className="rounded-full px-2.5 py-1 text-[11px] leading-[1.3]"
                        style={{
                          border: `1px solid ${expandHex(widget.theme.textColor)}44`,
                          color: widget.theme.textColor,
                        }}
                      >
                        {text}
                      </span>
                    ))}
                </div>
              )}

              <div
                className="flex items-center gap-2 rounded-full px-2.5 py-1.5"
                style={{ border: `1px solid ${expandHex(widget.theme.textColor)}33` }}
              >
                <span className="text-[11px] opacity-60">Сообщение</span>
                <span
                  className="ml-auto flex h-5 w-5 items-center justify-center rounded-full text-[11px]"
                  style={{
                    backgroundColor: widget.theme.primaryColor,
                    color: contrastOn(widget.theme.primaryColor),
                  }}
                  aria-hidden="true"
                >
                  ↑
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <ColorField
              id="widget-primary-color"
              label="Основной цвет"
              hint="Шапка, кнопка отправки"
              value={widget.theme.primaryColor}
              onChange={(value) => updateTheme('primaryColor', value)}
            />
            <ColorField
              id="widget-bg-color"
              label="Фон окна"
              hint="Подложка чата"
              value={widget.theme.bgColor}
              onChange={(value) => updateTheme('bgColor', value)}
            />
            <ColorField
              id="widget-text-color"
              label="Цвет текста"
              hint="Сообщения и подписи"
              value={widget.theme.textColor}
              onChange={(value) => updateTheme('textColor', value)}
            />
          </div>

          <div>
            <label htmlFor="settings-avatar" className="block text-[12px] font-medium text-agentos-graphite">
              Логотип клиники (URL)
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="settings-avatar"
                type="url"
                value={widget.avatarUrl}
                maxLength={500}
                onChange={(event) => setWidget((current) => ({ ...current, avatarUrl: event.target.value }))}
                placeholder="https://clinic.ge/logo.png"
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
              />
              {avatarPreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarPreview}
                  alt="Предпросмотр логотипа"
                  className="h-10 w-10 shrink-0 rounded-full border border-agentos-line object-cover"
                />
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
              Ссылка http(s):// или путь от корня сайта, например <code>/logo.png</code>. Пусто —
              в шапке будет зелёная точка «онлайн».
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="settings-welcome" className="block text-[12px] font-medium text-agentos-graphite">
                Приветствие
              </label>
              <span className="text-[11px] text-agentos-subtle">
                {widget.welcomeMessage.length} / {MAX_WELCOME_MESSAGE}
              </span>
            </div>
            <textarea
              id="settings-welcome"
              value={widget.welcomeMessage}
              rows={3}
              maxLength={MAX_WELCOME_MESSAGE}
              onChange={(event) => setWidget((current) => ({ ...current, welcomeMessage: event.target.value }))}
              placeholder="Здравствуйте! Я AI-консьерж клиники. Чем могу помочь?"
              className="mt-1.5 w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2.5 text-[13px] leading-[1.5] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
            />
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
              Первое сообщение в чате. Пишите на языке клиники — он же задан ниже.
            </p>
          </div>

          <div>
            <label htmlFor="settings-lang" className="block text-[12px] font-medium text-agentos-graphite">
              Язык интерфейса
            </label>
            <select
              id="settings-lang"
              value={widget.lang}
              onChange={(event) =>
                setWidget((current) => ({ ...current, lang: event.target.value as WidgetLang }))
              }
              className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors focus:border-agentos-ink sm:max-w-[260px]"
            >
              {WIDGET_LANGS.map((lang) => (
                <option key={lang} value={lang}>
                  {LANG_LABELS[lang]}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
              Подписи формы, placeholder&apos;ы и aria-label. Ответы консьержа — на языке вопроса.
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="block text-[12px] font-medium text-agentos-graphite">Быстрые кнопки</span>
              <span className="text-[11px] text-agentos-subtle">
                {widget.quickReplies.length} / {MAX_QUICK_REPLIES}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">
              Показываются под приветствием. Словами пациента: «Записаться», «Цены», «Адрес».
            </p>

            {widget.quickReplies.length > 0 && (
              <div className="mt-2 space-y-2">
                {widget.quickReplies.map((text, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      type="text"
                      value={text}
                      maxLength={MAX_QUICK_REPLY_LENGTH}
                      aria-label={`Текст кнопки ${index + 1}`}
                      onChange={(event) => updateQuickReply(index, event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
                    />
                    <button
                      type="button"
                      onClick={() => removeQuickReply(index)}
                      aria-label={`Удалить кнопку ${text || index + 1}`}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-[15px] leading-none text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            {widget.quickReplies.length < MAX_QUICK_REPLIES && (
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  value={newReply}
                  maxLength={MAX_QUICK_REPLY_LENGTH}
                  onChange={(event) => setNewReply(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addQuickReply();
                    }
                  }}
                  placeholder="Новая кнопка"
                  className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-faint focus:border-agentos-ink"
                />
                <button
                  type="button"
                  onClick={addQuickReply}
                  disabled={!newReply.trim()}
                  className="inline-flex h-9 items-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  Добавить
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || !widgetDirty}
              onClick={() => void saveWidget()}
              className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {saving ? 'Сохраняем…' : 'Сохранить оформление'}
            </button>
            {widgetDirty && !saving && (
              <span className="text-[11px] text-agentos-subtle">Есть несохранённые изменения</span>
            )}
          </div>
          <p className="text-[11px] leading-[1.5] text-agentos-subtle">
            В демо-режиме витрины настройки сохраняются в localStorage браузера; на сервере — в
            конфиг клиента через API и попадают в <code>/api/widget/config</code>.
          </p>
        </div>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>Ключ API</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">Доступ к виджету</h2>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12px] text-agentos-graphite">
              {showKey ? apiKey || '—' : maskApiKey(apiKey) || '—'}
            </code>
            <button
              type="button"
              onClick={() => setShowKey((current) => !current)}
              aria-pressed={showKey}
              aria-label={showKey ? 'Скрыть ключ' : 'Показать ключ'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {showKey ? (
                <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
            <CopyButton value={apiKey} label="Копировать ключ" variant="outline" iconOnly className="shrink-0" />
          </div>

          <p className="text-[12px] leading-[1.55] text-agentos-muted">
            Ключ подставляется в скрипт установки автоматически. Перевыпуск меняет ключ везде: сайт
            снова заработает только после замены скрипта.
          </p>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Тарифы и оплата
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              Поддержка
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>

          {!confirmingKey ? (
            <button
              type="button"
              onClick={() => setConfirmingKey(true)}
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              <RefreshCw size={13} strokeWidth={1.8} aria-hidden="true" />
              Перевыпустить ключ
            </button>
          ) : (
            <div className="rounded-control border border-agentos-line bg-agentos-bg px-3.5 py-3">
              <p className="text-[12px] leading-[1.55] text-agentos-graphite">
                Виджет на сайте перестанет работать до замены скрипта. Продолжить?
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRegenerateKey}
                  className="inline-flex h-8 items-center rounded-control bg-agentos-down px-3 text-[12px] font-medium text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
                >
                  Перевыпустить
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingKey(false)}
                  className="inline-flex h-8 items-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-agentos-ink">Аккаунт</p>
          <p className="mt-0.5 truncate text-[12px] text-agentos-muted">
            {account?.email} ·{' '}
            {account?.plan === 'free' ? `бесплатный тариф, ${FREE_DIALOGS} диалогов` : `тариф ${account?.plan}`}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <LogOut size={13} strokeWidth={1.8} aria-hidden="true" />
          Выйти
        </button>
      </Card>

      {notice && (
        <p
          role="status"
          className={`rounded-control border border-agentos-line bg-agentos-card px-3.5 py-2.5 text-[12px] ${
            notice.tone === 'ok' ? 'text-agentos-upText' : 'text-agentos-down'
          }`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}

/**
 * Пара «свотч + hex» для одного цвета темы.
 *
 * Два поля, а не одно: `<input type="color">` открывает системную палитру
 * (быстро), а текстовое принимает вставленный из брендбука hex. Значение
 * хранится как есть, чтобы пользователь мог печатать `#` и короткую форму.
 */
function ColorField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12px] font-medium text-agentos-graphite">
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={expandHex(value)}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label}: палитра`}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-[6px] border border-agentos-line bg-agentos-card p-0.5"
        />
        <input
          type="text"
          value={value}
          maxLength={7}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label}: hex`}
          className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-2.5 font-mono text-[12px] uppercase text-agentos-ink outline-none transition-colors focus:border-agentos-ink"
        />
      </div>
      <p className="mt-1 text-[11px] leading-[1.4] text-agentos-subtle">{hint}</p>
    </div>
  );
}
