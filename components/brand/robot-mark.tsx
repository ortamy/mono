import type { SVGProps } from 'react';

type RobotMarkProps = {
  /** Сторона квадрата в px: 40 в шапке виджета, крупнее — на лендинге. */
  size?: number;
  /** Цвет самого робота. */
  ink?: string;
  /** Цвет «вырезов» — глаз и линии над усами. Должен совпадать с подложкой. */
  cutout?: string;
  title?: string;
} & Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'width' | 'height' | 'fill'>;

/**
 * Робот-джентльмен — знак AI-консьержа: антенна, квадратная голова, круглые
 * глаза, усы с поднятыми кончиками и бабочка.
 *
 * Геометрия повторяет инлайн-SVG в public/widget.js (там тот же viewBox
 * 0 0 64 64). Дублирование осознанное: виджет — самодостаточный файл без
 * сборки и импортов, поэтому общий модуль ему недоступен. При правке формы
 * меняйте оба места.
 */
export default function RobotMark({
  size = 40,
  ink = 'currentColor',
  cutout = '#141417',
  title,
  ...props
}: RobotMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      shapeRendering="geometricPrecision"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...props}
    >
      {title ? <title>{title}</title> : null}
      <g fill={ink}>
        <circle cx="32" cy="5.5" r="4" />
        <rect x="30.4" y="8.5" width="3.2" height="5" rx="1.6" />
        <rect x="13" y="13" width="38" height="26" rx="9.5" />
        <rect x="7.6" y="22.5" width="3.4" height="9.5" rx="1.7" />
        <rect x="53" y="22.5" width="3.4" height="9.5" rx="1.7" />
        <path d="M8 44 C8 39 13 36.5 19 36.5 C25 36.5 30 39 32 41.5 C34 39 39 36.5 45 36.5 C51 36.5 56 39 56 44 C56 49 50 52 43 51.5 C37 51 33 48 32 46 C31 48 27 51 21 51.5 C14 52 8 49 8 44 Z" />
        <path d="M21 55 L21 63 L30.5 59 Z" />
        <path d="M43 55 L43 63 L33.5 59 Z" />
        <circle cx="32" cy="59" r="2.5" />
      </g>
      <g fill={cutout}>
        <circle cx="24" cy="24.5" r="4.2" />
        <circle cx="40" cy="24.5" r="4.2" />
      </g>
      <path
        d="M8.5 41.5 C14 37.5 24 37 31 40 C31.5 40.4 32.5 40.4 33 40 C40 37 50 37.5 55.5 41.5"
        stroke={cutout}
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
