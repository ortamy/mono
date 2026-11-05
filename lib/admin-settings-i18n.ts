/**
 * Подписи раздела «Настройки» админки.
 *
 * Отдельным модулем по тому же принципу, что `admin-i18n-ops.ts` и
 * `admin-dev-mode-i18n.ts`: `lib/admin-i18n.ts` уже больше 5000 строк, и новый
 * связный экран там окончательно теряется.
 *
 * Подписи кнопок — не длиннее двух слов (docs/ENGINEERING_RULES.md §5).
 */

export interface AdminSettingsMessages {
  /** Пункт меню и заголовок панели. */
  heading: string;
  /** Одна строка о том, где действуют настройки. */
  subtitle: string;
  search: {
    label: string;
    placeholder: string;
    empty: string;
    emptyHint: string;
    clear: string;
  };
  groups: {
    ui: string;
    sections: string;
    state: string;
    reset: string;
  };
  /** Область действия: браузер админа или система целиком. */
  scope: {
    browser: string;
    system: string;
  };
  devMode: {
    title: string;
    hint: string;
    on: string;
    off: string;
  };
  liveMrr: {
    title: string;
    hint: string;
    /** Показывается, когда Developer Mode выключен: зависимость видна сразу. */
    disabled: string;
  };
  startTab: {
    title: string;
    hint: string;
    /** Значение «запомнить последнюю открытую». */
    last: string;
  };
  sections: {
    hint: string;
    alwaysVisible: string;
    hiddenCount: (count: number) => string;
    restore: string;
    toggle: (name: string) => string;
  };
  state: {
    storageTitle: string;
    storageHint: string;
    storageSupabase: string;
    storageFile: string;
    storageUnknown: string;
    diagnosticsTitle: string;
    diagnosticsHint: string;
    copy: string;
    copied: string;
    copyFailed: string;
  };
  reset: {
    title: string;
    hint: string;
    button: string;
    confirmTitle: string;
    confirmHint: string;
    confirm: string;
    cancel: string;
    done: string;
  };
  defaults: {
    changed: string;
    restore: string;
    restoreAria: (name: string) => string;
  };
  saved: (time: string) => string;
  saveError: string;
  undo: string;
  undone: string;
}

const RU: AdminSettingsMessages = {
  heading: 'Настройки',
  subtitle: 'Личные настройки этого браузера. Применяются сразу.',
  search: {
    label: 'Поиск настроек',
    placeholder: 'Найти настройку',
    empty: 'Ничего не найдено',
    emptyHint: 'Попробуйте другое слово или очистите поиск.',
    clear: 'Очистить',
  },
  groups: {
    ui: 'Интерфейс',
    sections: 'Разделы',
    state: 'Состояние',
    reset: 'Сброс',
  },
  scope: {
    browser: 'Этот браузер',
    system: 'Система',
  },
  devMode: {
    title: 'Режим разработчика',
    hint: 'Островок с метриками и лист оркестратора. Выключите, если HUD мешает.',
    on: 'Включён',
    off: 'Выключен',
  },
  liveMrr: {
    title: 'Живой MRR',
    hint: 'Обновлять сумму в островке раз в минуту и при возврате на вкладку.',
    disabled: 'Сначала включите Developer Mode.',
  },
  startTab: {
    title: 'Стартовая вкладка',
    hint: 'Что открывать на /admin сразу после входа.',
    last: 'Последняя открытая',
  },
  sections: {
    hint: 'Скрытые разделы не мешают в меню, но остаются доступны по адресу. «Обзор» скрыть нельзя.',
    alwaysVisible: 'Всегда в меню',
    hiddenCount: (count) => `Скрыто: ${count}`,
    restore: 'Вернуть все',
    toggle: (name) => `Показывать раздел «${name}»`,
  },
  state: {
    storageTitle: 'Хранилище',
    storageHint: 'Откуда админка читает данные.',
    storageSupabase: 'Supabase',
    storageFile: 'Файлы',
    storageUnknown: 'Проверяется',
    diagnosticsTitle: 'Диагностика',
    diagnosticsHint: 'Скопировать состояние для поддержки.',
    copy: 'Скопировать',
    copied: 'Диагностика скопирована',
    copyFailed: 'Не удалось скопировать',
  },
  reset: {
    title: 'Сброс',
    hint: 'Вернуть все настройки этого браузера к заводским.',
    button: 'Сбросить',
    confirmTitle: 'Сбросить всё?',
    confirmHint:
      'Вернутся Developer Mode, живой MRR, стартовая вкладка и скрытые разделы.',
    confirm: 'Сбросить',
    cancel: 'Отмена',
    done: 'Настройки сброшены',
  },
  defaults: {
    changed: 'Изменено',
    restore: 'Вернуть',
    restoreAria: (name) => `Вернуть по умолчанию: ${name}`,
  },
  saved: (time) => `Сохранено в этом браузере · ${time}`,
  saveError: 'Не сохранено: браузер запретил запись',
  undo: 'Отменить',
  undone: 'Изменение отменено',
};

const EN: AdminSettingsMessages = {
  heading: 'Settings',
  subtitle: 'Personal settings for this browser. Applied immediately.',
  search: {
    label: 'Search settings',
    placeholder: 'Find a setting',
    empty: 'Nothing found',
    emptyHint: 'Try another word or clear the search.',
    clear: 'Clear',
  },
  groups: {
    ui: 'Interface',
    sections: 'Sections',
    state: 'Status',
    reset: 'Reset',
  },
  scope: {
    browser: 'This browser',
    system: 'System',
  },
  devMode: {
    title: 'Developer Mode',
    hint: 'The metrics island and the orchestrator sheet. Turn it off if the HUD gets in the way.',
    on: 'On',
    off: 'Off',
  },
  liveMrr: {
    title: 'Live MRR',
    hint: 'Refresh the island amount every minute and when the tab becomes visible.',
    disabled: 'Turn on Developer Mode first.',
  },
  startTab: {
    title: 'Start tab',
    hint: 'What /admin opens right after sign-in.',
    last: 'Last opened',
  },
  sections: {
    hint: 'Hidden sections leave the menu but stay reachable by URL. “Overview” cannot be hidden.',
    alwaysVisible: 'Always in menu',
    hiddenCount: (count) => `Hidden: ${count}`,
    restore: 'Restore all',
    toggle: (name) => `Show section “${name}”`,
  },
  state: {
    storageTitle: 'Storage',
    storageHint: 'Where the admin reads data from.',
    storageSupabase: 'Supabase',
    storageFile: 'Files',
    storageUnknown: 'Checking',
    diagnosticsTitle: 'Diagnostics',
    diagnosticsHint: 'Copy the state for support.',
    copy: 'Copy',
    copied: 'Diagnostics copied',
    copyFailed: 'Could not copy',
  },
  reset: {
    title: 'Reset',
    hint: 'Restore every setting in this browser to its factory value.',
    button: 'Reset',
    confirmTitle: 'Reset everything?',
    confirmHint:
      'Developer Mode, live MRR, the start tab and hidden sections return to their defaults.',
    confirm: 'Reset',
    cancel: 'Cancel',
    done: 'Settings reset',
  },
  defaults: {
    changed: 'Changed',
    restore: 'Restore',
    restoreAria: (name) => `Restore default: ${name}`,
  },
  saved: (time) => `Saved in this browser · ${time}`,
  saveError: 'Not saved: the browser blocked storage',
  undo: 'Undo',
  undone: 'Change undone',
};

export const ADMIN_SETTINGS_RU: AdminSettingsMessages = RU;
export const ADMIN_SETTINGS_EN: AdminSettingsMessages = EN;
