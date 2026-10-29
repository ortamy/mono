/**
 * Демо-звонок голосового AI-администратора (/voice).
 *
 * Своего аудиофайла у студии пока нет, поэтому демо озвучивает браузерный
 * синтезатор речи: кнопка запускает скрипт разговора, строки подсвечиваются
 * синхронно со звуком. Лейбл под плеером честно говорит, что в продукте голос
 * синтезирует ElevenLabs, — обещать «запись настоящего звонка» нельзя.
 *
 * Компонент клиентский: speechSynthesis живёт только в браузере. Если API нет
 * (старый Safari, отключённые голоса), кнопка скрывается, а расшифровка
 * остаётся доступной.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';

type Speaker = 'ai' | 'patient';
type Lang = 'ru' | 'en';

interface ScriptLine {
  speaker: Speaker;
  time: string;
  text: string;
}

interface DemoCopy {
  badge: string;
  langTag: string;
  script: ScriptLine[];
  stopAria: string;
  playAria: string;
  stop: string;
  again: string;
  play: string;
  unsupported: string;
  progress: (current: number, total: number) => string;
  speakerAi: string;
  speakerClient: string;
  footnote: string;
}

/**
 * Сценарий и подписи — словарь на два языка, как требует правило локализации:
 * русская страница не должна тащить английский текст в демо, а /en/voice —
 * русский. Озвучка идёт браузерным синтезатором на языке страницы.
 */
const COPY: Record<Lang, DemoCopy> = {
  ru: {
    badge: 'Демо-звонок',
    langTag: 'RU',
    script: [
      { speaker: 'ai', time: '00:00', text: 'Добрый вечер, стоматология Dental House. Меня зовут Нино, слушаю вас.' },
      { speaker: 'patient', time: '00:05', text: 'Здравствуйте. Сколько стоит профессиональная чистка?' },
      { speaker: 'ai', time: '00:10', text: 'Профессиональная чистка — от 100 лари вместе с консультацией. В четверг есть окно в 19:30, в пятницу — в 11:00.' },
      { speaker: 'patient', time: '00:19', text: 'Давайте в четверг.' },
      { speaker: 'ai', time: '00:22', text: 'Отлично. Подскажите, пожалуйста, имя и номер телефона.' },
      { speaker: 'patient', time: '00:27', text: 'Марина, +995 555 12 34 56.' },
      { speaker: 'ai', time: '00:32', text: 'Марина, записала вас на четверг, 19:30, на чистку. За день до приёма пришлю напоминание. До встречи.' },
    ],
    stopAria: 'Остановить демо-звонок',
    playAria: 'Послушать демо-звонок',
    stop: 'Остановить',
    again: 'Слушать снова',
    play: 'Послушать',
    unsupported: 'Браузер не поддерживает синтез речи. Ниже — полная расшифровка демо-звонка.',
    progress: (current, total) => `Воспроизведение: фраза ${current + 1} из ${total}`,
    speakerAi: 'AI-администратор',
    speakerClient: 'Клиент',
    footnote: 'Демо озвучено браузерным синтезатором. В продукте голос синтезирует ElevenLabs — с паузами и интонацией.',
  },
  en: {
    badge: 'Demo call',
    langTag: 'EN',
    script: [
      { speaker: 'ai', time: '00:00', text: 'Good evening, Dental House. My name is Nino, how can I help you?' },
      { speaker: 'patient', time: '00:05', text: 'Hi. How much is a professional cleaning?' },
      { speaker: 'ai', time: '00:10', text: 'Professional cleaning starts at 100 lari including the consultation. We have Thursday at 7:30 pm and Friday at 11 am.' },
      { speaker: 'patient', time: '00:19', text: 'Thursday works for me.' },
      { speaker: 'ai', time: '00:22', text: 'Great. Could I have your name and phone number, please?' },
      { speaker: 'patient', time: '00:27', text: 'Marina, +995 555 12 34 56.' },
      { speaker: 'ai', time: '00:32', text: 'Marina, you are booked for Thursday at 7:30 pm for a cleaning. I will send a reminder the day before. See you.' },
    ],
    stopAria: 'Stop the demo call',
    playAria: 'Play the demo call',
    stop: 'Stop',
    again: 'Play again',
    play: 'Play',
    unsupported: 'This browser does not support speech synthesis. The full demo transcript is below.',
    progress: (current, total) => `Playing line ${current + 1} of ${total}`,
    speakerAi: 'AI administrator',
    speakerClient: 'Client',
    footnote: 'The demo is voiced by the browser synthesizer. In production ElevenLabs speaks with pauses and intonation.',
  },
};

/**
 * Волна фиксированной формы: высоты считаются детерминированно, чтобы
 * серверный и клиентский рендер совпадали и не давали hydration mismatch.
 */
const WAVE = Array.from({ length: 56 }, (_, index) => {
  const shape = Math.abs(Math.sin(index * 0.55) * Math.cos(index * 0.21));
  return 16 + Math.round(shape * 84);
});

export default function VoiceDemo({ lang = 'ru' }: { lang?: Lang }) {
  const copy = COPY[lang];
  const script = copy.script;
  const [supported, setSupported] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(-1);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    setSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
    return () => {
      alive.current = false;
      window.speechSynthesis?.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    setPlaying(false);
  }, []);

  const play = useCallback(() => {
    if (!supported) return;

    const synth = window.speechSynthesis;
    synth.cancel();

    setCurrent(0);
    setPlaying(true);

    // Голоса могут быть ещё не загружены — тогда остаётся язык по умолчанию.
    // Для клиента берём второй голос того же языка, если он есть, и опускаем
    // тембр: так реплики двух собеседников не сливаются в один голос.
    const voiceLang = lang === 'en' ? 'en' : 'ru';
    const voices = synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith(voiceLang));
    const aiVoice = voices[0];
    const patientVoice = voices[1] ?? voices[0];

    script.forEach((line, index) => {
      const utterance = new SpeechSynthesisUtterance(line.text);
      utterance.lang = voiceLang === 'en' ? 'en-US' : 'ru-RU';
      if (line.speaker === 'ai' && aiVoice) utterance.voice = aiVoice;
      if (line.speaker === 'patient' && patientVoice) utterance.voice = patientVoice;
      utterance.rate = line.speaker === 'ai' ? 1.02 : 0.98;
      utterance.pitch = line.speaker === 'ai' ? 1.04 : 0.82;

      utterance.onstart = () => {
        if (alive.current) setCurrent(index);
      };
      utterance.onend = () => {
        if (alive.current && index === script.length - 1) setPlaying(false);
      };
      utterance.onerror = () => {
        if (alive.current && index === script.length - 1) setPlaying(false);
      };

      synth.speak(utterance);
    });
  }, [supported, lang, script]);

  const progress =
    current < 0 ? 0 : playing ? (current + 1) / script.length : current === script.length - 1 ? 1 : (current + 1) / script.length;

  return (
    <div className="rounded-[12px] border border-agentos-line bg-agentos-bg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agentos-line px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
          <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-muted">{copy.badge}</span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-agentos-faint">{copy.langTag} · 00:38</span>
      </div>

      <div className="border-b border-agentos-line px-4 py-5 sm:px-5">
        <div className="flex flex-wrap items-center gap-4">
          {supported ? (
            <button
              type="button"
              onClick={playing ? stop : play}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              aria-label={playing ? copy.stopAria : copy.playAria}
            >
              {playing ? (
                <Pause size={13} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Play size={14} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
              )}
              {playing ? copy.stop : current >= 0 ? copy.again : copy.play}
            </button>
          ) : null}

          <div className="min-w-0 flex-1">
            <div className="flex h-10 items-end gap-[2px]" aria-hidden="true">
              {WAVE.map((height, index) => {
                const filled = index / WAVE.length < progress;
                return (
                  <span
                    key={index}
                    style={{ height: `${height}%` }}
                    className={cn('flex-1 rounded-[1px] transition-colors', filled ? 'bg-agentos-ink' : 'bg-agentos-line')}
                  />
                );
              })}
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-agentos-faint">
              <span>{current >= 0 ? script[current].time : '00:00'}</span>
              <span>00:38</span>
            </div>
          </div>
        </div>

        {!supported && (
          <p className="mt-4 text-[12px] leading-[1.5] text-agentos-muted" role="status">
            {copy.unsupported}
          </p>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {playing && current >= 0 ? copy.progress(current, script.length) : ''}
        </p>
      </div>

      <ol className="divide-y divide-agentos-line">
        {script.map((line, index) => {
          const active = current === index;
          return (
            <li
              key={`${line.time}-${line.speaker}`}
              className={cn('grid grid-cols-[44px_1fr] gap-3 px-4 py-3 transition-colors sm:px-5', active && 'bg-agentos-soft')}
            >
              <span className="pt-0.5 font-mono text-[11px] tabular-nums text-agentos-faint">{line.time}</span>
              <div>
                <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  {line.speaker === 'ai' ? copy.speakerAi : copy.speakerClient}
                </p>
                <p
                  className={cn(
                    'mt-1 text-[13.5px] leading-[1.55]',
                    line.speaker === 'ai' ? 'text-agentos-ink' : 'text-agentos-muted',
                  )}
                >
                  {line.text}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <p className="border-t border-agentos-line px-4 py-3 text-[11px] leading-[1.5] text-agentos-muted sm:px-5">
        {copy.footnote}
      </p>
    </div>
  );
}
