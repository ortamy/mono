'use client';

import { motion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FAQ } from './copy';

/**
 * Accessible accordion with every answer present in the HTML (SEO/no-JS
 * baseline), animated with framer-motion. Collapsed panels are `inert`, so the
 * DOM text is crawlable but not read or focusable for assistive tech.
 *
 * The first answer starts open. Reduced motion is read after mount, not during
 * render: the server has no media query, and branching during hydration would
 * mismatch the markup.
 */
export default function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  return (
    <div className="ag-faq">
      {FAQ.items.map((item, index) => {
        const isOpen = openIndex === index;
        const buttonId = `agentic-faq-button-${index}`;
        const panelId = `agentic-faq-panel-${index}`;

        return (
          <div key={item.q} className="ag-faq-item" data-open={isOpen}>
            <button
              type="button"
              id={buttonId}
              className="ag-faq-q"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? -1 : index)}
            >
              <span>{item.q}</span>
              <span className="ag-faq-icon">
                <Plus size={14} strokeWidth={2} aria-hidden="true" />
              </span>
            </button>

            <motion.div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className="ag-faq-a"
              initial={false}
              animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
              inert={!isOpen}
            >
              <p className="ag-faq-a-inner">{item.a}</p>
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}
