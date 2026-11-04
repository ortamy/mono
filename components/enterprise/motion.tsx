'use client';

/**
 * Scroll reveal для страниц /enterprise и /argus.
 *
 * Реализация одна на весь проект — `components/ui/motion/reveal.tsx`. Файл
 * оставлен тонким реэкспортом: импорты в секциях enterprise не переписываем,
 * а вторую копию не заводим (docs/ui/COMPONENTS.md, § 3.3 — «Reveal: новых
 * копий нет»). Поведение и пропсы прежние: delay/y/className.
 */
export { default } from '@/components/ui/motion/reveal';
