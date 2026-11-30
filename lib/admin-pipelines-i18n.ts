/**
 * Тексты вкладки «Пиплайны».
 *
 * Вынесены отдельным модулем, как `lib/admin-i18n-datasets.ts`: основной
 * словарь админки уже большой, а редактор графов — отдельный экран со своим
 * набором подписей. Оба языка обязательны: это тип, а не пожелание.
 */

export interface AdminPipelinesMessages {
  heading: string;
  subtitle: string;
  graphLabel: string;
  nameLabel: string;
  namePlaceholder: string;
  newGraph: string;
  newGraphName: string;
  save: string;
  saving: string;
  saved: string;
  unsaved: string;
  unsavedConfirm: string;
  loading: string;
  loadError: string;
  retry: string;
  empty: string;
  emptyHint: string;
  version: (version: number) => string;
  status: Record<'draft' | 'live' | 'archived', string>;
  palette: {
    title: string;
    hint: string;
    searchLabel: string;
    searchPlaceholder: string;
    loading: string;
    agents: string;
    hitl: string;
    hitlHint: string;
    empty: string;
    add: string;
    addAria: (name: string) => string;
  };
  canvas: {
    empty: string;
    emptyHint: string;
    selectHint: string;
    entry: string;
    end: string;
  };
  node: {
    title: string;
    idLabel: string;
    idHint: string;
    idTaken: string;
    kindAgent: string;
    kindHitl: string;
    agentLabel: string;
    agentPlaceholder: string;
    agentMissing: string;
    taskLabel: string;
    taskPlaceholder: string;
    retryLabel: string;
    attemptsLabel: string;
    attemptsHint: string;
    backoffLabel: string;
    backoffHint: string;
    titleLabel: string;
    titlePlaceholder: string;
    optionsLabel: string;
    optionsPlaceholder: string;
    optionsHint: string;
    entryButton: string;
    entryActive: string;
    delete: string;
    deleteConfirm: string;
  };
  edge: {
    title: string;
    fromLabel: string;
    toLabel: string;
    conditional: string;
    pathLabel: string;
    pathPlaceholder: string;
    opLabel: string;
    valueLabel: string;
    valuePlaceholder: string;
    valueHint: string;
    existsHint: string;
    delete: string;
    deleteConfirm: string;
  };
  validation: {
    title: string;
    errors: string;
    warnings: string;
    ok: string;
    emptyGraph: string;
    noEntry: string;
    missingAgent: (nodeId: string, slug: string) => string;
  };
  saveError: {
    name: string;
    conflict: string;
    generic: string;
  };
  common: {
    close: string;
    cancel: string;
  };
}

export const ADMIN_PIPELINES_RU: AdminPipelinesMessages = {
  heading: 'Конструктор пайплайнов',
  subtitle:
    'Собирайте граф из агентов и HITL-узлов: роли, инструкции, повторы и условные переходы. Сохранённый граф можно запустить и смотреть по узлам.',
  graphLabel: 'Граф',
  nameLabel: 'Название',
  namePlaceholder: 'Например, Скан → Анализ → Решение',
  newGraph: 'Новый граф',
  newGraphName: 'Новый граф',
  save: 'Сохранить',
  saving: 'Сохранение…',
  saved: 'Сохранено',
  unsaved: 'Не сохранено',
  unsavedConfirm: 'В графе есть несохранённые изменения. Продолжить и потерять их?',
  loading: 'Загрузка графов…',
  loadError: 'Не удалось загрузить графы',
  retry: 'Повторить',
  empty: 'Графов нет',
  emptyHint: 'Создайте граф или выберите существующий.',
  version: (version) => `v${version}`,
  status: {
    draft: 'Черновик',
    live: 'Активен',
    archived: 'Архив',
  },
  palette: {
    title: 'Палитра',
    hint: 'Перетащите на холст или нажмите «Добавить».',
    searchLabel: 'Поиск агентов',
    searchPlaceholder: 'Имя или slug',
    loading: 'Загрузка агентов…',
    agents: 'Агенты',
    hitl: 'HITL',
    hitlHint: 'Остановка для решения человека',
    empty: 'Агенты не найдены',
    add: 'Добавить',
    addAria: (name) => `Добавить агента ${name} на холст`,
  },
  canvas: {
    empty: 'Холст пуст',
    emptyHint: 'Перетащите агента из палитры слева.',
    selectHint: 'Выберите узел или связь, чтобы изменить настройки.',
    entry: 'Вход',
    end: 'Конец',
  },
  node: {
    title: 'Настройки узла',
    idLabel: 'ID узла',
    idHint: 'Латиница, цифры, _ и -; меняется вместе с рёбрами.',
    idTaken: 'ID уже занят',
    kindAgent: 'Агент',
    kindHitl: 'HITL',
    agentLabel: 'Роль',
    agentPlaceholder: 'Выберите агента',
    agentMissing: 'не в каталоге',
    taskLabel: 'Инструкция',
    taskPlaceholder: 'Что агент должен сделать на этом шаге',
    retryLabel: 'Повторы',
    attemptsLabel: 'Попытки',
    attemptsHint: '1–10',
    backoffLabel: 'Задержка',
    backoffHint: 'мс',
    titleLabel: 'Заголовок',
    titlePlaceholder: 'Что решает человек',
    optionsLabel: 'Варианты',
    optionsPlaceholder: 'approve, reject',
    optionsHint: 'Через запятую',
    entryButton: 'Сделать входным',
    entryActive: 'Это вход',
    delete: 'Удалить',
    deleteConfirm: 'Удалить узел и его связи?',
  },
  edge: {
    title: 'Настройки связи',
    fromLabel: 'Откуда',
    toLabel: 'Куда',
    conditional: 'Условный переход',
    pathLabel: 'Путь',
    pathPlaceholder: 'status или input.goal',
    opLabel: 'Оператор',
    valueLabel: 'Значение',
    valuePlaceholder: 'error',
    valueHint: 'Строка, число, true/false или JSON в кавычках.',
    existsHint: 'Оператор exists не требует значения.',
    delete: 'Удалить',
    deleteConfirm: 'Удалить связь?',
  },
  validation: {
    title: 'Проверка графа',
    errors: 'Ошибки',
    warnings: 'Предупреждения',
    ok: 'Ошибок нет',
    emptyGraph: 'Добавьте хотя бы один узел.',
    noEntry: 'Выберите входной узел.',
    missingAgent: (nodeId, slug) => `Узел «${nodeId}»: агент «${slug}» не найден в каталоге.`,
  },
  saveError: {
    name: 'Укажите название графа.',
    conflict: 'Граф изменён в другой вкладке. Перечитайте его и сохраните снова.',
    generic: 'Не удалось сохранить граф.',
  },
  common: {
    close: 'Закрыть',
    cancel: 'Отмена',
  },
};

export const ADMIN_PIPELINES_EN: AdminPipelinesMessages = {
  heading: 'Pipeline builder',
  subtitle:
    'Build a graph from agents and HITL nodes: roles, instructions, retries and conditional edges. A saved graph can be run and inspected node by node.',
  graphLabel: 'Graph',
  nameLabel: 'Name',
  namePlaceholder: 'For example, Scan → Analyze → Decision',
  newGraph: 'New graph',
  newGraphName: 'New graph',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved',
  unsaved: 'Unsaved',
  unsavedConfirm: 'The graph has unsaved changes. Continue and lose them?',
  loading: 'Loading graphs…',
  loadError: 'Could not load graphs',
  retry: 'Retry',
  empty: 'No graphs',
  emptyHint: 'Create a graph or pick an existing one.',
  version: (version) => `v${version}`,
  status: {
    draft: 'Draft',
    live: 'Live',
    archived: 'Archived',
  },
  palette: {
    title: 'Palette',
    hint: 'Drag onto the canvas or press Add.',
    searchLabel: 'Search agents',
    searchPlaceholder: 'Name or slug',
    loading: 'Loading agents…',
    agents: 'Agents',
    hitl: 'HITL',
    hitlHint: 'Pause for a human decision',
    empty: 'No agents found',
    add: 'Add',
    addAria: (name) => `Add agent ${name} to the canvas`,
  },
  canvas: {
    empty: 'Canvas is empty',
    emptyHint: 'Drag an agent from the palette on the left.',
    selectHint: 'Select a node or an edge to edit its settings.',
    entry: 'Entry',
    end: 'End',
  },
  node: {
    title: 'Node settings',
    idLabel: 'Node ID',
    idHint: 'Latin letters, digits, _ and -; edges follow the rename.',
    idTaken: 'ID is already taken',
    kindAgent: 'Agent',
    kindHitl: 'HITL',
    agentLabel: 'Role',
    agentPlaceholder: 'Select an agent',
    agentMissing: 'not in catalogue',
    taskLabel: 'Instruction',
    taskPlaceholder: 'What the agent should do at this step',
    retryLabel: 'Retries',
    attemptsLabel: 'Attempts',
    attemptsHint: '1–10',
    backoffLabel: 'Backoff',
    backoffHint: 'ms',
    titleLabel: 'Title',
    titlePlaceholder: 'What the human decides',
    optionsLabel: 'Options',
    optionsPlaceholder: 'approve, reject',
    optionsHint: 'Comma separated',
    entryButton: 'Make entry',
    entryActive: 'Entry node',
    delete: 'Delete',
    deleteConfirm: 'Delete this node and its edges?',
  },
  edge: {
    title: 'Edge settings',
    fromLabel: 'From',
    toLabel: 'To',
    conditional: 'Conditional edge',
    pathLabel: 'Path',
    pathPlaceholder: 'status or input.goal',
    opLabel: 'Operator',
    valueLabel: 'Value',
    valuePlaceholder: 'error',
    valueHint: 'A string, number, true/false or quoted JSON.',
    existsHint: 'The exists operator needs no value.',
    delete: 'Delete',
    deleteConfirm: 'Delete this edge?',
  },
  validation: {
    title: 'Graph check',
    errors: 'Errors',
    warnings: 'Warnings',
    ok: 'No errors',
    emptyGraph: 'Add at least one node.',
    noEntry: 'Select the entry node.',
    missingAgent: (nodeId, slug) => `Node “${nodeId}”: agent “${slug}” is not in the catalogue.`,
  },
  saveError: {
    name: 'Enter a graph name.',
    conflict: 'The graph was changed in another tab. Reload it and save again.',
    generic: 'Could not save the graph.',
  },
  common: {
    close: 'Close',
    cancel: 'Cancel',
  },
};
