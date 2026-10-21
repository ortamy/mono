'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { langFromPathname } from '@/lib/locale';

export default function HtmlLangSync() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = langFromPathname(pathname ?? '/');
    }
  }, [pathname]);
  return null;
}