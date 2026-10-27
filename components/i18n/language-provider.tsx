'use client';

/**
 * Контекст языка кабинетов (/dashboard, /admin).
 *
 * Почему контекст, а не путь: у внутренних страниц один адрес и один набор
 * статических файлов, поэтому язык — это клиентское состояние, а не сегмент URL
 * (подробности — в lib/i18n.ts).
 *
 * SSR и статический экспорт рендерят русский вариант, а сохранённый выбор
 * применяется в первом эффекте. Гидратация из-за этого не расходится: первый
 * рендер на клиенте совпадает с серверным, язык меняется уже после монтирования.
 * Кабинет и так показывает экран «Загрузка кабинета…», пока AuthGate проверяет
 * сессию, поэтому подмены текста на глазах у пользователя не видно.
 */

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import {
  LANGUAGE_STORAGE_KEY,
  applyDocumentLanguage,
  normalizeLanguage,
  readStoredLanguage,
  storeLanguage,
  type Language,
} from '@/lib/i18n';

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
}

/**
 * Значение по умолчанию — русский без возможности переключения.
 *
 * Нужно, чтобы общие компоненты (например, CopyButton) не падали на страницах
 * вне провайдера: их подключают и /partners, где локализация пока не нужна.
 */
const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ru',
  setLang: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('ru');

  // Сохранённый выбор применяем после монтирования: до гидратации localStorage
  // недоступен, и трогать разметку нельзя.
  useEffect(() => {
    const stored = readStoredLanguage();
    setLangState(stored);
    applyDocumentLanguage(stored);
  }, []);

  const setLang = useCallback((next: Language) => {
    const value = normalizeLanguage(next);
    setLangState(value);
    storeLanguage(value);
    applyDocumentLanguage(value);
  }, []);

  // Одна и та же вкладка кабинета в другом окне не должна «отставать»: выбор
  // языка переезжает через storage-событие, как тема сайта.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== LANGUAGE_STORAGE_KEY) return;
      const next = normalizeLanguage(event.newValue);
      setLangState(next);
      applyDocumentLanguage(next);
    }

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return <LanguageContext.Provider value={{ lang, setLang }}>{children}</LanguageContext.Provider>;
}

/** Текущий язык и его смена. Вне провайдера — русский. */
export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
