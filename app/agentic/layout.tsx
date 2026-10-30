import './agentic.css';

/**
 * Layout for the /agentic campaign page.
 *
 * The route is dark-only by design. `data-theme="dark"` re-points the shared
 * `--mono-*` tokens for this subtree only; the document background and the
 * global skip link are handled by the `:has(#agentic-root)` rules in
 * `agentic.css`, so no global layout or header file is touched.
 *
 * The inline `<noscript>` style is the no-JS baseline: scroll reveals are
 * server-rendered at `opacity: 0` (framer-motion inline styles), and without
 * JS they must be forced visible instead of leaving a blank page.
 */
export default function AgenticLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="agentic-root" data-theme="dark" className="agentic-root">
      <noscript>
        <style>{'[data-ag-reveal]{opacity:1!important;transform:none!important}'}</style>
      </noscript>
      {children}
    </div>
  );
}
