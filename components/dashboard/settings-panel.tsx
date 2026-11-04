'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Eye, EyeOff, LogOut, RefreshCw } from 'lucide-react';
import { CopyButton } from './copy-button';
import { Card, Eyebrow } from './ui';
import { useDashboardI18n } from './i18n';
import { regenerateApiKey, saveAccount, signOut } from '@/lib/accounts/browser';
import { FREE_DIALOGS, maskApiKey, type Account, type IntelligenceLevel } from '@/lib/accounts/types';
import { intelligenceRank } from '@/lib/agents/intelligence';
import { IntelligenceBadge, intelligenceLabel } from '@/components/ui/intelligence-badge';
import { intelligenceExpired } from '@/lib/accounts/types';
import { IntelligenceArtifacts } from './intelligence-artifacts';
import { IntelligenceCheckout } from './intelligence-checkout';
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
 * Настройки аккаунта: профиль компании, домен, выключатель виджета и ключ.
 *
 * Всё сохраняется в аккаунт (`saveAccount`), а не в состояние компонента:
 * иначе после перезагрузки страницы владелец компании видел бы старые значения
 * и не понимал, применились ли изменения на сайте.
 *
 * Подписи, подсказки и уведомления приходят из словаря кабинета: панель
 * самая текстовая в кабинете, и в английской версии меняется всё — от
 * названия полей до подтверждения перевыпуска ключа.
 */
export function SettingsPanel({ account, onSaved }: SettingsPanelProps) {
  const router = useRouter();
  const { t } = useDashboardI18n();

  // Уровень интеллекта: показываем то, что действует сейчас. Апселл ведёт на
  // /pricing#intelligence, а не в клиентскую мутацию: уровень — денежная
  // сущность, её выдаёт команда после счёта.
  const currentLevel: IntelligenceLevel = account?.intelligenceLevel ?? 'standard';
  const purchasedLevel = account?.intelligenceLevelPurchased ?? null;
  const levelRows: Array<{ id: IntelligenceLevel; text: string }> = [
    { id: 'standard', text: t.settings.intelligenceStandard },
    { id: 'mindful', text: t.settings.intelligenceMindful },
    { id: 'super-smart', text: t.settings.intelligenceSuper },
  ];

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
      [t.settings.primaryColor, widget.theme.primaryColor],
      [t.settings.bgColor, widget.theme.bgColor],
      [t.settings.textColor, widget.theme.textColor],
    ];
    const badColor = colors.find(([, value]) => !isHexColor(value));
    if (badColor) {
      setNotice({ tone: 'error', text: t.settings.colorFormat(badColor[0]) });
      return;
    }

    const avatar = widget.avatarUrl.trim();
    if (avatar && normalizeAvatarUrl(avatar) !== avatar) {
      setNotice({ tone: 'error', text: t.settings.logoUrlError });
      return;
    }

    if (!widget.welcomeMessage.trim()) {
      setNotice({ tone: 'error', text: t.settings.welcomeEmpty });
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
    const saved = await persist({ widget: normalized }, t.settings.appearanceSaved);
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
        text: cause instanceof Error ? cause.message : t.settings.saveFailed,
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
      setNotice({ tone: 'ok', text: t.settings.keyRotated });
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : t.settings.keyRotateFailed,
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
          <Eyebrow>{t.settings.profileEyebrow}</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.settings.profileTitle}
          </h2>
          <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">{t.settings.profileText}</p>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div>
            <label htmlFor="settings-clinic" className="block text-[12px] font-medium text-agentos-graphite">
              {t.settings.clinicLabel}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-clinic"
                type="text"
                value={clinicName}
                maxLength={120}
                onChange={(event) => setClinicName(event.target.value)}
                placeholder={t.settings.clinicPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || clinicName.trim() === (account?.clinicName ?? '')}
                onClick={() => persist({ clinicName: clinicName.trim() }, t.settings.nameSaved)}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {t.settings.saveButton}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="settings-domain" className="block text-[12px] font-medium text-agentos-graphite">
              {t.settings.domainLabel}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id="settings-domain"
                type="text"
                value={domain}
                maxLength={190}
                onChange={(event) => setDomain(event.target.value)}
                placeholder={t.settings.domainPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              <button
                type="button"
                disabled={saving || domain.trim() === (account?.domain ?? '')}
                onClick={() => persist({ domain }, t.settings.domainSaved)}
                className="inline-flex h-10 items-center justify-center rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite disabled:cursor-not-allowed disabled:bg-agentos-soft disabled:text-agentos-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                {t.settings.saveButton}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.domainHint}</p>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-[8px] border border-agentos-line bg-agentos-bg px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-agentos-ink">{t.settings.widgetOnTitle}</p>
              <p className="mt-0.5 text-[11px] leading-[1.5] text-agentos-muted">{t.settings.widgetOnText}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={widgetEnabled}
              aria-label={t.settings.widgetToggleAria}
              disabled={saving}
              onClick={() => {
                const next = !widgetEnabled;
                setWidgetEnabled(next);
                void persist(
                  { widgetEnabled: next },
                  next ? t.settings.widgetOnToast : t.settings.widgetOffToast,
                );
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
          <Eyebrow>{t.settings.widgetEyebrow}</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.settings.widgetTitle}
          </h2>
          <p className="mt-1 text-[12px] leading-[1.5] text-agentos-muted">{t.settings.widgetText}</p>
        </div>

        <div className="space-y-5 px-5 py-4 sm:px-6">
          {/* Живой предпросмотр: клиент видит, что получат посетители, не уходя на демо. */}
          <div className="overflow-hidden rounded-agentos border border-agentos-line">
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
                {account?.clinicName?.trim() || t.nav.accountFallback}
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
                {widget.welcomeMessage.trim() || t.settings.previewWelcomeFallback}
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
                <span className="text-[11px] opacity-60">{t.settings.previewMessage}</span>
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
              label={t.settings.primaryColor}
              hint={t.settings.primaryColorHint}
              paletteLabel={t.settings.colorPaletteAria}
              hexLabel={t.settings.colorHexAria}
              value={widget.theme.primaryColor}
              onChange={(value) => updateTheme('primaryColor', value)}
            />
            <ColorField
              id="widget-bg-color"
              label={t.settings.bgColor}
              hint={t.settings.bgColorHint}
              paletteLabel={t.settings.colorPaletteAria}
              hexLabel={t.settings.colorHexAria}
              value={widget.theme.bgColor}
              onChange={(value) => updateTheme('bgColor', value)}
            />
            <ColorField
              id="widget-text-color"
              label={t.settings.textColor}
              hint={t.settings.textColorHint}
              paletteLabel={t.settings.colorPaletteAria}
              hexLabel={t.settings.colorHexAria}
              value={widget.theme.textColor}
              onChange={(value) => updateTheme('textColor', value)}
            />
          </div>

          <div>
            <label htmlFor="settings-avatar" className="block text-[12px] font-medium text-agentos-graphite">
              {t.settings.logoLabel}
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="settings-avatar"
                type="url"
                value={widget.avatarUrl}
                maxLength={500}
                onChange={(event) => setWidget((current) => ({ ...current, avatarUrl: event.target.value }))}
                placeholder={t.settings.logoPlaceholder}
                className="h-10 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[13px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
              />
              {avatarPreview && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarPreview}
                  alt={t.settings.logoPreviewAlt}
                  className="h-10 w-10 shrink-0 rounded-full border border-agentos-line object-cover"
                />
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.logoHint}</p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="settings-welcome" className="block text-[12px] font-medium text-agentos-graphite">
                {t.settings.welcomeLabel}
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
              placeholder={t.settings.welcomePlaceholder}
              className="mt-1.5 w-full resize-y rounded-control border border-agentos-line bg-agentos-card px-3 py-2.5 text-[13px] leading-[1.5] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
            />
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.welcomeHint}</p>
          </div>

          <div>
            <label htmlFor="settings-lang" className="block text-[12px] font-medium text-agentos-graphite">
              {t.settings.widgetLangLabel}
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
                  {t.settings.widgetLangNames[lang]}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.widgetLangHint}</p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="block text-[12px] font-medium text-agentos-graphite">
                {t.settings.quickRepliesTitle}
              </span>
              <span className="text-[11px] text-agentos-subtle">
                {widget.quickReplies.length} / {MAX_QUICK_REPLIES}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.quickRepliesHint}</p>

            {widget.quickReplies.length > 0 && (
              <div className="mt-2 space-y-2">
                {widget.quickReplies.map((text, index) => (
                  <div key={index} className="flex gap-2">
                    <input
                      type="text"
                      value={text}
                      maxLength={MAX_QUICK_REPLY_LENGTH}
                      aria-label={t.settings.quickReplyAria(index + 1)}
                      onChange={(event) => updateQuickReply(index, event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
                    />
                    <button
                      type="button"
                      onClick={() => removeQuickReply(index)}
                      aria-label={t.settings.quickReplyDeleteAria(text, index + 1)}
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
                  placeholder={t.settings.newReplyPlaceholder}
                  className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] text-agentos-ink outline-none transition-colors placeholder:text-agentos-subtle focus:border-agentos-ink"
                />
                <button
                  type="button"
                  onClick={addQuickReply}
                  disabled={!newReply.trim()}
                  className="inline-flex h-9 items-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {t.settings.addButton}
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
              {saving ? t.settings.saving : t.settings.saveAppearance}
            </button>
            {widgetDirty && !saving && (
              <span className="text-[11px] text-agentos-subtle">{t.settings.dirtyNotice}</span>
            )}
          </div>
          <p className="text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.demoNote}</p>
        </div>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>{t.settings.intelligenceEyebrow}</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.settings.intelligenceTitle}
          </h2>
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-agentos-muted">{t.settings.intelligenceNow}</span>
            <IntelligenceBadge level={currentLevel} size="sm" />
            {purchasedLevel && (
              <span className="text-[11px] text-agentos-subtle">
                {account?.intelligenceExpiresAt
                  ? intelligenceExpired(account.intelligenceExpiresAt)
                    ? t.settings.intelligenceExpired(account.intelligenceExpiresAt.slice(0, 10))
                    : t.settings.intelligenceUntil(account.intelligenceExpiresAt.slice(0, 10))
                  : t.settings.intelligenceNoExpiry}
              </span>
            )}
          </div>

          <ul className="space-y-1.5">
            {levelRows.map((row) => {
              const included = intelligenceRank(currentLevel) >= intelligenceRank(row.id);
              return (
                <li
                  key={row.id}
                  className={`flex items-start gap-2 text-[12px] leading-[1.55] ${
                    included ? 'text-agentos-graphite' : 'text-agentos-subtle'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full ${
                      included ? 'bg-agentos-up' : 'bg-agentos-faint'
                    }`}
                  />
                  <span>
                    <span className="mr-1.5 font-medium text-agentos-ink">{intelligenceLabel(row.id)}</span>
                    {row.text.replace(/^(Standard|Mindful|Super Smart)\s*—\s*/, '')}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="text-[12px] leading-[1.55] text-agentos-muted">{t.settings.intelligenceNote}</p>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing#intelligence"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {t.settings.intelligenceCta}
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {t.settings.supportLink}
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>

          <IntelligenceCheckout />
          <IntelligenceArtifacts />
        </div>
      </Card>

      <Card>
        <div className="border-b border-agentos-line px-5 py-3.5 sm:px-6">
          <Eyebrow>{t.settings.apiKeyEyebrow}</Eyebrow>
          <h2 className="mt-1 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
            {t.settings.apiKeyTitle}
          </h2>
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
              aria-label={showKey ? t.settings.hideKeyAria : t.settings.showKeyAria}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              {showKey ? (
                <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Eye size={15} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
            <CopyButton value={apiKey} label={t.settings.copyKey} variant="outline" iconOnly className="shrink-0" />
          </div>

          <p className="text-[12px] leading-[1.55] text-agentos-muted">{t.settings.keyNote}</p>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {t.settings.plansLink}
              <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
            >
              {t.settings.supportLink}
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
              {t.settings.regenerate}
            </button>
          ) : (
            <div className="rounded-control border border-agentos-line bg-agentos-bg px-3.5 py-3">
              <p className="text-[12px] leading-[1.55] text-agentos-graphite">{t.settings.regenerateConfirm}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRegenerateKey}
                  className="inline-flex h-8 items-center rounded-control bg-agentos-down px-3 text-[12px] font-medium text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
                >
                  {t.settings.regenerateShort}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingKey(false)}
                  className="inline-flex h-8 items-center rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
                >
                  {t.settings.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-agentos-ink">{t.settings.accountTitle}</p>
          <p className="mt-0.5 truncate text-[12px] text-agentos-muted">
            {account?.email} ·{' '}
            {account?.plan === 'free'
              ? t.settings.freePlanLine(FREE_DIALOGS)
              : t.settings.paidPlanLine(account?.plan ?? '')}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex h-9 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
        >
          <LogOut size={13} strokeWidth={1.8} aria-hidden="true" />
          {t.settings.signOut}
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
  paletteLabel,
  hexLabel,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  /** Шаблон подписи палитры: «{label}: палитра». */
  paletteLabel: (label: string) => string;
  /** Шаблон подписи hex-поля: «{label}: hex». */
  hexLabel: (label: string) => string;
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
          aria-label={paletteLabel(label)}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-control border border-agentos-line bg-agentos-card p-0.5"
        />
        <input
          type="text"
          value={value}
          maxLength={7}
          onChange={(event) => onChange(event.target.value)}
          aria-label={hexLabel(label)}
          className="h-9 min-w-0 flex-1 rounded-control border border-agentos-line bg-agentos-card px-2.5 font-mono text-[12px] uppercase text-agentos-ink outline-none transition-colors focus:border-agentos-ink"
        />
      </div>
      <p className="mt-1 text-[11px] leading-[1.4] text-agentos-subtle">{hint}</p>
    </div>
  );
}
