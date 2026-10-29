import type { SVGProps } from 'react';
import { PATH_TELEGRAM, PATH_WHATSAPP } from '@/components/agents/stack-logo-paths';

/**
 * Брендовые марки соцсетей для подвала: Telegram, WhatsApp и конверт почты.
 *
 * Почему не lucide: в lucide-react 1.61 брендовых иконок больше нет
 * (`Linkedin`, `Instagram`, `Github` → undefined), а подвал должен выглядеть
 * как у Supabase — сплошными фирменными знаками, а не контурными подделками.
 *
 * Поэтому здесь лежат официальные path-данные Simple Icons 14.12.0 (MIT) и
 * Material-конверт (Apache 2.0), вшитые инлайном: без npm-пакета, сетевых
 * запросов и сторонних SVG-файлов. viewBox 0 0 24 24, заливка currentColor,
 * размер задаёт вызывающая сторона. Исключение из правила «иконки только
 * lucide-react» зафиксировано в docs/ui/RULES.md §5.
 */

type IconProps = SVGProps<SVGSVGElement>;

function Mark({ d, ...props }: IconProps & { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d={d} />
    </svg>
  );
}

export function TelegramIcon(props: IconProps) {
  return <Mark d={PATH_TELEGRAM} {...props} />;
}

export function WhatsAppIcon(props: IconProps) {
  return <Mark d={PATH_WHATSAPP} {...props} />;
}

/** Конверт из Material Icons (Apache 2.0): silhouette, как у брендовых марок. */
const PATH_EMAIL =
  'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z';

export function EmailIcon(props: IconProps) {
  return <Mark d={PATH_EMAIL} {...props} />;
}


