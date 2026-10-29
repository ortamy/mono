'use client';

import { useEffect, useMemo, useState } from 'react';
import Reveal from '@/components/reveal';
import { track } from '@/lib/track';
import type { CalculatorConfig } from '@/lib/web-types';

/** Разбор числового поля: пустая строка — «не заполнено», мусор — ошибка. */
function parseAmount(raw: string | undefined): { value: number; error: string | null } {
  const text = (raw ?? '').trim();
  if (text === '') return { value: 0, error: null };
  const normalized = text.replace(/\s/g, '').replace(',', '.');
  const value = Number(normalized);
  if (!Number.isFinite(value)) return { value: 0, error: 'Введите число' };
  if (value < 0) return { value: 0, error: 'Значение не может быть отрицательным' };
  return { value, error: null };
}

export default function Calculator({ config, analyticsEnabled = false }: { config: CalculatorConfig; analyticsEnabled?: boolean }) {
  const [values, setValues] = useState<Record<string, string>>({});

  const check = parseAmount(values.check);
  const clients = parseAmount(values.clients);
  const errors = useMemo(() => {
    const next: Record<string, string> = {};
    if (check.error) next.check = check.error;
    if (clients.error) next.clients = clients.error;
    return next;
  }, [check.error, clients.error]);

  const revenue = check.value * clients.value;
  const showOutput = !check.error && !clients.error && check.value > 0 && clients.value > 0;

  useEffect(() => { if (showOutput) track(analyticsEnabled, 'calc_run'); }, [analyticsEnabled, showOutput]);

  return <section className="web-calculator" id="calculator"><Reveal><div className="section-heading"><p className="eyebrow">/ КАЛЬКУЛЯТОР ROI</p><h2>Посчитайте,<br /><em>как вернутся инвестиции.</em></h2></div></Reveal><Reveal><form className="calc-form" onSubmit={(event) => event.preventDefault()} noValidate>{config.fields.map((field) => <div className="field" key={field.id}><label htmlFor={`calc-${field.id}`}>{field.label}</label>{field.type === 'select' ? <select id={`calc-${field.id}`} value={values[field.id] || ''} onChange={(event) => setValues((previous) => ({ ...previous, [field.id]: event.target.value }))}><option value="">Выберите...</option>{field.options?.map((option) => <option key={option} value={option}>{option}</option>)}</select> : <input id={`calc-${field.id}`} name={field.id} inputMode="decimal" placeholder={field.placeholder} value={values[field.id] || ''} aria-invalid={errors[field.id] ? 'true' : undefined} aria-describedby={errors[field.id] ? `calc-${field.id}-error` : undefined} onChange={(event) => setValues((previous) => ({ ...previous, [field.id]: event.target.value }))} />}{errors[field.id] && <p className="field-error" id={`calc-${field.id}-error`} role="alert">{errors[field.id]}</p>}</div>)}</form></Reveal>{showOutput && <Reveal><div className="calc-output"><p className="calc-result">Прогноз: {clients.value} клиентов × {check.value.toLocaleString('en-US')} $ = {revenue.toLocaleString('en-US')} $/мес дополнительной выручки.</p><p className="calc-result">Окупаемость пакета «Рост» — {(config.growth_price / revenue).toFixed(1)} мес.</p></div></Reveal>}<Reveal><p className="calc-disclaimer">{config.disclaimer}</p></Reveal></section>;
}