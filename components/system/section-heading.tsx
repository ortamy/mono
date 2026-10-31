interface SectionHeadingProps {
  /** Id of the rendered <h2>, referenced by the section's aria-labelledby. */
  id: string;
  label: string;
  title: string;
  lead?: string;
}

/**
 * Section header for the /system landing: a small mono eyebrow, a tight
 * semibold H2 and an optional muted lead — the same rhythm as the other mono.
 * marketing pages.
 */
export default function SectionHeading({ id, label, title, lead }: SectionHeadingProps) {
  return (
    <>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ {label}</p>
      <h2
        id={id}
        className="mt-4 max-w-[780px] text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]"
      >
        {title}
      </h2>
      {lead ? (
        <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {lead}
        </p>
      ) : null}
    </>
  );
}
