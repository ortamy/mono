interface SectionHeadingProps {
  id: string;
  label: string;
  title: string;
  lead?: string;
}

/**
 * Shared section header: mono eyebrow, hairline, tight H2 and an optional lead.
 * The H2 keeps the id so each `<section aria-labelledby>` points at a real
 * heading, not at a decorative label.
 */
export default function SectionHeading({ id, label, title, lead }: SectionHeadingProps) {
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {label}
        </span>
      </div>
      <h2
        id={id}
        className="mt-5 max-w-[820px] text-balance text-[30px] font-semibold leading-[1.08] tracking-[-1.5px] text-agentos-ink sm:text-[42px] sm:tracking-[-1.9px]"
      >
        {title}
      </h2>
      {lead ? (
        <p className="mt-5 max-w-[620px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {lead}
        </p>
      ) : null}
    </>
  );
}
