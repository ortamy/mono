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
  subtitle: string;
  /** Пустая строка-подсказка под заголовком группы. */
  devMode: {
    title: string;
    hint: string;
    on: string;
    off: string;
  };
  liveMrr: {
    title: string;
    hint: string;
  };
  startTab: {
    title: string;
    hint: string;
  };
  reset: {
    title: string;
    hint: string;
    button: string;
    done: string;
  };
  saved: string;
}

const RU: AdminSettingsMessages = {
  heading: 'Настройки',
  subtitle: 'Личные переключатели админки: они хранятся в браузере, а не в базе.',
  devMode: {
    title: 'Режим разработчика',
    hint: 'Островок с метриками и лист оркестратора. Выключите, если HUD мешает.',
    on: 'Включён',
    off: 'Выключен',
  },
  liveMrr: {
    title: 'Живой MRR',
    hint: 'Обновлять сумму в островке раз в минуту и при возврате на вкладку.',
  },
  startTab: {
    title: 'Стартовая вкладка',
    hint: 'Что открывать на /admin сразу после входа.',
  },
  reset: {
    title: 'Сброс',
    hint: 'Вернуть все переключатели к заводским значениям.',
    button: 'Сбросить',
    done: 'Настройки сброшены',
  },
  saved: 'Сохранено',
};

const EN: AdminSettingsMessages = {
  heading: 'Settings',
  subtitle: 'Personal admin switches: stored in this browser, not in the database.',
  devMode: {
    title: 'Developer Mode',
    hint: 'The metrics island and the orchestrator sheet. Turn it off if the HUD gets in the way.',
    on: 'On',
    off: 'Off',
  },
  liveMrr: {
    title: 'Live MRR',
    hint: 'Refresh the island amount every minute and when the tab becomes visible.',
  },
  startTab: {
    title: 'Start tab',
    hint: 'What /admin opens right after sign-in.',
  },
  reset: {
    title: 'Reset',
    hint: 'Restore every switch to its factory value.',
    button: 'Reset',
    done: 'Settings reset',
  },
  saved: 'Saved',
};

export const ADMIN_SETTINGS_RU: AdminSettingsMessages = RU;
export const ADMIN_SETTINGS_EN: AdminSettingsMessages = EN;
