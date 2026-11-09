'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileText, Upload } from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import { createAdminPromptbook, uploadAdminPromptbookFile } from '@/lib/admin/client';
import {
  analyzeAdminKnowledgeFromPromptbooks,
  type RequiredDocId,
  type RequiredDocState,
  type RequiredDocStatus,
} from '@/lib/knowledge-health';
import type { AdminMessages } from '@/lib/admin-i18n';
import type { Promptbook, PromptbookFile, PromptbookStorage } from '@/lib/promptbooks/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { ProgressBar } from './metrics-ui';
import { Card } from './ui';

/**
 * Готовность базы знаний администратора.
 *
 * Задача: до запуска агента видеть, каких обязательных документов контекста нет
 * в библиотеке и доходят ли загруженные до моделей. Оценку и сопоставление имён
 * считает `lib/knowledge-health.ts` — здесь только показ и загрузка, поэтому
 * пороги и веса не дублируются: одна точка правды на админку и кабинет клиента.
 *
 * Данные приходят от панели промптбуков: второй запрос к API библиотеки на этой
 * же вкладке был бы лишним round-trip и мог бы разойтись с её списком.
 * После загрузки файла панель обновляет своё состояние через `onFileUploaded`,
 * поэтому чек-лист пересчитывается без повторного запроса.
 */

export interface KnowledgeChecklistProps {
  /** Карточки промптбуков: из них выбирается цель загрузки. */
  promptbooks: Promptbook[];
  /** Метаданные файлов контекста (миграция 060). */
  files: PromptbookFile[];
  /** Уже переведённый текст ошибки чтения файлов; пусто — список прочитан. */
  filesError: string;
  /** Режим хранения файлов: `'file'` — миграция 060 не применена. */
  filesStorage: PromptbookStorage | null;
  /** Панель ещё грузит список: оценку не показываем, чтобы не мигнуть нулём. */
  loading: boolean;
  /**
   * Панель успешно прочитала данные. `false` при ошибке запроса: файлов в
   * состоянии нет, но это не «ничего не загружено», а «мы не знаем».
   */
  loaded: boolean;
  onPromptbookCreated: (promptbook: Promptbook) => void;
  onFileUploaded: (file: PromptbookFile) => void;
}

/** Ровно те форматы, которые читает сервер: PDF/DOCX отклоняются на его стороне. */
const FILE_ACCEPT = '.md,.markdown,.txt,.csv,.json,.yml,.yaml';

/**
 * Значение селекта для создания карточки. Не может совпасть с id промптбука,
 * потому что id приходят из базы (uuid), а префикс `__` в них не встречается.
 */
const CREATE_CARD = '__create__';

/**
 * Заголовок карточки-контейнера. Уходит в API как данные, поэтому не в словаре:
 * это имя сущности, а не подпись кнопки, и оно не переводится.
 */
const KNOWLEDGE_CARD_TITLE = 'Mono Knowledge Base';

/**
 * Текст-семя новой карточки. Не пустой и заметно короче лимита 20 000 символов:
 * карточка создаётся ради файлов, а не ради промпта. Без текста сервер отклонит
 * создание (`content` обязателен), поэтому абзац объясняет, что сюда грузить.
 */
const KNOWLEDGE_CARD_SEED =
  'Mono — агентная операционная система для бизнеса: контекст, агенты и действия в одном контуре.\n\n' +
  'Это карточка-контейнер для обязательных документов базы знаний. Загрузите к ней PRICING.md, ' +
  'SALES-PLAYBOOK.md и ARCHITECTURE.md, затем привяжите карточку к ролям в блоке «Файлы контекста»: ' +
  'без привязки файлы не попадают в промпт агентов, а в чек-листе документ остаётся «загружен», но не «готов».';

/**
 * Бейдж статуса — текст плюс тон, а не только цвет: цвет без подписи нечитаем
 * для дальтоников и для скринридера. Токены те же, что у статусных блоков
 * админки; `warnSoft`/`warnLine` в палитре нет, поэтому «загружено» живёт на
 * нейтральной поверхности.
 *
 * `unbound` — это не «готово»: файл лежит в карточке, но карточка не привязана
 * к ролям, значит контекст не доходит до модели (`lib/promptbooks/context.ts`
 * отбирает файлы через привязку). Поэтому статус подписан отдельным словом, а
 * не зелёной галочкой.
 */
const BADGE_CLASS: Record<RequiredDocStatus, string> = {
  ready: 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText',
  unbound: 'border-agentos-line bg-agentos-soft text-agentos-warn',
  missing: 'border-agentos-downLine bg-agentos-downSoft text-agentos-down',
};

const SECONDARY_CLASS =
  'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30';

export default function KnowledgeChecklist({
  promptbooks,
  files,
  filesError,
  filesStorage,
  loading,
  loaded,
  onPromptbookCreated,
  onFileUploaded,
}: KnowledgeChecklistProps) {
  const { t } = useAdminI18n();
  const copy = t.knowledgeBase;

  const health = useMemo(
    () => analyzeAdminKnowledgeFromPromptbooks({ promptbooks, files, filesError }),
    [promptbooks, files, filesError],
  );

  /** Пусто — карточка не выбрана; загрузка в таком состоянии недоступна. */
  const [targetId, setTargetId] = useState('');
  const [creating, setCreating] = useState(false);
  /** id документа, который грузится сейчас: остальные кнопки ждут его. */
  const [uploading, setUploading] = useState<RequiredDocId | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'ok' | 'neutral'>('ok');

  const targetCard = useMemo(
    () => promptbooks.find((promptbook) => promptbook.id === targetId) ?? null,
    [promptbooks, targetId],
  );

  /**
   * Пока панель грузится, файлов ещё нет: `health.known` был бы true, а оценка —
   * честным нулём на пустых данных. Это ложь в интерфейсе, поэтому до конца
   * загрузки показываем прочерк, как и при нечитаемом списке файлов. Ошибка
   * запроса панели тоже даёт `loaded: false`: файлы не прочитаны, а не пусты.
   */
  const scoreKnown = health.known && loaded;

  function showNotice(text: string, tone: 'ok' | 'neutral' = 'ok') {
    setError('');
    setNotice(text);
    setNoticeTone(tone);
  }

  async function handleCreateCard() {
    if (creating) return;

    setCreating(true);
    setError('');
    setNotice('');

    const result = await createAdminPromptbook({
      title: KNOWLEDGE_CARD_TITLE,
      category: 'knowledge',
      content: KNOWLEDGE_CARD_SEED,
    });

    setCreating(false);

    if (!result.ok) {
      setError(t.errors.map(result.error) || copy.createError);
      return;
    }

    onPromptbookCreated(result.promptbook);
    setTargetId(result.promptbook.id);
    showNotice(copy.created);
  }

  function handleTargetChange(value: string) {
    if (value === CREATE_CARD) {
      void handleCreateCard();
      return;
    }

    setTargetId(value);
    setError('');
    setNotice('');
  }

  async function handleUpload(docId: RequiredDocId, file: File | null) {
    if (!file || !targetId || uploading) return;

    setUploading(docId);
    setError('');
    setNotice('');

    const result = await uploadAdminPromptbookFile(targetId, file);

    setUploading(null);

    if (!result.ok) {
      // 409 — файл с таким именем уже есть в карточке. Это не сбой загрузки,
      // а состояние данных: красный алерт заставил бы админа чинить то, что не
      // сломано. Показываем нейтральную заметку и оставляем список на месте.
      if (result.status === 409) {
        showNotice(copy.alreadyUploaded, 'neutral');
        return;
      }

      setError(t.errors.map(result.error) || copy.uploadError);
      return;
    }

    onFileUploaded(result.file);
    showNotice(copy.uploaded);
  }

  return (
    <Card className="mb-4 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
            {copy.eyebrow}
          </p>
          <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.3px] text-agentos-ink">
            {copy.title}
          </h3>
          <p className="mt-1 max-w-[560px] text-[11.5px] leading-[1.55] text-agentos-subtle">
            {copy.note}
          </p>
        </div>

        <p className="shrink-0 text-right text-[24px] font-semibold leading-none tracking-[-0.8px] tabular-nums text-agentos-ink">
          {scoreKnown ? `${health.score}%` : '—'}
          {!scoreKnown && <span className="sr-only">{copy.scoreUnknown}</span>}
        </p>
      </div>

      {scoreKnown && (
        <div className="mt-3">
          <ProgressBar value={health.score} max={100} tone={health.score === 100 ? 'up' : 'ink'} />
        </div>
      )}

      {!loaded ? (
        loading && (
          <p className="mt-4 inline-flex items-center gap-2 text-[12px] text-agentos-muted">
            <ThinkingOrb state="working" size={20} label="Загрузка" />
            {copy.loading}
          </p>
        )
      ) : (
        <>
          <label className="mt-4 block text-[12px] text-agentos-muted">
            {copy.targetLabel}
            <select
              value={targetId}
              onChange={(event) => handleTargetChange(event.target.value)}
              disabled={creating}
              aria-busy={creating}
              className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:opacity-60 sm:max-w-[320px]"
            >
              <option value="">{copy.targetEmpty}</option>
              {promptbooks.map((promptbook) => (
                <option key={promptbook.id} value={promptbook.id}>
                  {promptbook.title}
                </option>
              ))}
              <option value={CREATE_CARD}>{creating ? copy.creating : copy.targetCreate}</option>
            </select>
          </label>

          {!targetCard && (
            <p className="mt-2 text-[11px] leading-[1.5] text-agentos-subtle">{copy.noTarget}</p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-3 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[12px] leading-[1.55] text-agentos-down"
            >
              {error}
            </p>
          )}

          {notice && !error && (
            <p
              role="status"
              className={cn(
                'mt-3 rounded-control border px-3 py-2 text-[12px] leading-[1.55]',
                noticeTone === 'ok'
                  ? 'border-agentos-upLine bg-agentos-upSoft text-agentos-upText'
                  : 'border-agentos-line bg-agentos-soft text-agentos-muted',
              )}
            >
              {notice}
            </p>
          )}

          {/* При нечитаемом списке файлов строки не рисуем: «Нет файла» на каждый
              документ было бы утверждением, которого мы не знаем. */}
          {health.known && (
            <ul className="mt-3 divide-y divide-agentos-line border-t border-agentos-line">
              {health.docs.map((doc) => (
                <ChecklistRow
                  key={doc.id}
                  doc={doc}
                  copy={copy}
                  disabled={!targetCard || uploading !== null}
                  busy={uploading === doc.id}
                  onPick={(file) => void handleUpload(doc.id, file)}
                />
              ))}
            </ul>
          )}

          {filesError && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-control border border-agentos-downLine bg-agentos-downSoft px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-down"
            >
              <AlertTriangle
                size={13}
                strokeWidth={2}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              {filesError}
            </p>
          )}

          {filesStorage === 'file' && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-muted"
            >
              <AlertTriangle
                size={13}
                strokeWidth={2}
                className="mt-0.5 shrink-0 text-agentos-warn"
                aria-hidden="true"
              />
              {copy.storageFile}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

/**
 * Строка обязательного документа: имя, назначение, статус и загрузка.
 *
 * Скрытый input живёт в строке, а не в родителе: у каждого документа свой
 * диалог выбора файла, и ref на три input'а в одном компоненте только запутал бы
 * соответствие «какая кнопка открыла какой диалог».
 */
function ChecklistRow({
  doc,
  copy,
  disabled,
  busy,
  onPick,
}: {
  doc: RequiredDocState;
  copy: AdminMessages['knowledgeBase'];
  disabled: boolean;
  busy: boolean;
  onPick: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const labels = copy.docs[doc.id];

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-agentos-ink">
          <FileText
            size={12}
            strokeWidth={1.8}
            aria-hidden="true"
            className="shrink-0 text-agentos-faint"
          />
          <span className="truncate font-mono text-[11.5px]">{labels.name}</span>
        </p>
        <p className="mt-0.5 text-[11px] leading-[1.45] text-agentos-subtle">{labels.purpose}</p>
        {doc.fileName && (
          <p className="mt-0.5 truncate font-mono text-[10.5px] text-agentos-faint">
            {copy.foundAs(doc.fileName)}
          </p>
        )}
      </div>

      <span
        className={cn(
          'shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium',
          BADGE_CLASS[doc.status],
        )}
      >
        {copy.status[doc.status]}
      </span>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || busy}
        aria-busy={busy}
        className={SECONDARY_CLASS}
      >
        {busy ? (
          <ThinkingOrb state="working" size={20} label="Загрузка" />
        ) : (
          <Upload size={12} aria-hidden="true" />
        )}
        {busy ? copy.uploading : copy.upload}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={FILE_ACCEPT}
        aria-label={`${copy.upload} ${labels.name}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          // Значение сбрасываем сразу после чтения файла: повторный выбор того
          // же файла после 409 не вызовет `change`, и кнопка покажется мёртвой.
          event.target.value = '';
          onPick(file);
        }}
      />
    </li>
  );
}
