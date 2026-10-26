'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Sparkles } from 'lucide-react';

/**
 * Голосовой вход в консьержа на демо-странице ресторана.
 *
 * Это не второй чат: компонент распознаёт фразу и передаёт её живому виджету
 * через window.MonoWidget.ask(). Так демо показывает голосовой сценарий, но
 * ответы по-прежнему приходят из одной базы знаний и одного API.
 */

type RecognitionResult = {
  isFinal: boolean;
  0: { transcript: string };
};

type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
};

type RecognitionErrorEvent = {
  error?: string;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type WidgetWindow = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  MonoWidget?: { ask?: (text: string) => void };
};

const PROMPTS = [
  'Что сегодня попробовать?',
  'Подберите вино к хачапури',
  'Столик на веранде на вечер',
];

export default function RestaurantConcierge() {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState('Голосовой ввод · RU');
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const voiceBase = useRef('');
  const voiceFinal = useRef('');

  useEffect(() => {
    const widgetWindow = window as WidgetWindow;
    const Ctor = widgetWindow.SpeechRecognition || widgetWindow.webkitSpeechRecognition;
    if (!Ctor) return;

    const instance = new Ctor();
    instance.lang = 'ru-RU';
    instance.continuous = false;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    instance.onstart = () => {
      setListening(true);
      setNotice('Слушаю… Говорите');
    };
    instance.onresult = (event) => {
      let interim = '';
      let finalPart = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalPart += result[0].transcript;
        else interim += result[0].transcript;
      }
      if (finalPart) {
        voiceFinal.current += finalPart;
        setNotice('Готово. Проверьте текст и отправьте.');
      }
      const base = voiceBase.current;
      const spoken = `${base}${base ? ' ' : ''}${voiceFinal.current}${interim}`.replace(/\s+/g, ' ').trim();
      setText(spoken);
    };
    instance.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setNotice('Нет доступа к микрофону. Разрешите его в браузере.');
      } else if (event.error === 'no-speech') {
        setNotice('Не расслышал. Попробуйте ещё раз.');
      } else if (event.error !== 'aborted') {
        setNotice('Не удалось распознать. Попробуйте ещё раз.');
      }
      setListening(false);
    };
    instance.onend = () => {
      setListening(false);
      setNotice((current) =>
        current === 'Слушаю… Говорите' ? 'Не расслышал. Попробуйте ещё раз.' : current,
      );
    };

    recognition.current = instance;
    return () => {
      instance.onstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      try {
        instance.abort();
      } catch {
        /* браузер уже остановил запись */
      }
    };
  }, []);

  function toggleVoice() {
    if (!recognition.current) {
      setNotice('Голосовой ввод не поддерживается этим браузером — напишите текстом.');
      return;
    }
    if (listening) {
      recognition.current.stop();
      return;
    }
    voiceBase.current = text.trim();
    voiceFinal.current = '';
    setNotice('Слушаю… Говорите');
    try {
      recognition.current.start();
    } catch {
      setListening(false);
      setNotice('Микрофон занят. Попробуйте ещё раз.');
    }
  }

  function ask(value: string) {
    const message = value.trim();
    if (!message) return;
    if (listening) recognition.current?.stop();
    const api = (window as WidgetWindow).MonoWidget;
    if (!api || typeof api.ask !== 'function') {
      setNotice('Консьерж ещё загружается. Попробуйте через секунду.');
      return;
    }
    api.ask(message);
    setText('');
    setNotice('Открываю полный диалог…');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ask(text);
  }

  return (
    <div className="relative overflow-hidden rounded-[26px] border border-stone-900/10 bg-[#1d1915] p-5 text-stone-100 shadow-[0_36px_90px_-46px_rgba(41,37,36,0.85)] sm:p-7">
      <div className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-amber-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-orange-700/20 blur-3xl" />

      <div className="relative flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-amber-700 font-serif text-lg text-white">
            S
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-stone-100">Salobia · AI-консьерж</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-stone-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Онлайн
            </p>
          </div>
        </div>
        <span className="hidden shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[9px] uppercase tracking-[0.16em] text-stone-400 sm:inline-flex">
          Voice first
        </span>
      </div>

      <p className="relative mt-9 max-w-[26ch] font-serif text-[32px] leading-[1.04] tracking-[-1.2px] text-stone-50 sm:text-[38px]">
        Здравствуйте. <span className="italic text-stone-400">Подскажу по меню, вину и брони.</span>
      </p>
      <p className="relative mt-3 max-w-[38ch] text-[12px] leading-[1.6] text-stone-400">
        Скажите голосом или напишите — открою полный диалог с консьержем.
      </p>

      <div className="relative mt-6 flex flex-wrap gap-2">
        {PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => ask(prompt)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-left text-[11px] leading-tight text-stone-300 transition-colors hover:border-white/25 hover:bg-white/[0.11] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            <Sparkles size={11} strokeWidth={1.9} aria-hidden="true" />
            {prompt}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="relative mt-6">
        <div
          className={`flex items-center gap-2 rounded-2xl border p-2 transition-colors ${
            listening ? 'border-amber-400/60 bg-amber-400/10' : 'border-white/15 bg-white/[0.05]'
          }`}
        >
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? 'Остановить запись' : 'Сказать голосом'}
            aria-pressed={listening}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
              listening
                ? 'bg-amber-500 text-stone-950'
                : 'border border-white/15 bg-white/[0.06] text-stone-200 hover:bg-white/[0.12]'
            }`}
          >
            {listening && (
              <span className="absolute inset-0 animate-ping rounded-full bg-amber-400/30" aria-hidden="true" />
            )}
            {listening ? <MicOff size={16} strokeWidth={2} aria-hidden="true" /> : <Mic size={16} strokeWidth={2} aria-hidden="true" />}
          </button>

          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={listening ? 'Слушаю…' : 'Меню, вино или бронь'}
            aria-label="Сообщение консьержу"
            className="min-w-0 flex-1 bg-transparent px-1 text-[13px] text-stone-100 outline-none placeholder:text-stone-500"
          />

          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Отправить консьержу"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-600 text-white transition-colors hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            <Send size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 text-[10px] leading-[1.4] text-stone-500">
          <span role="status" aria-live="polite">
            {notice}
          </span>
          <span className="whitespace-nowrap font-mono uppercase tracking-[0.12em]">24/7</span>
        </div>
      </form>
    </div>
  );
}
