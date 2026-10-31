/**
 * Section header used by every block of the enterprise page: numbered eyebrow,
 * rule, tight H2 and an optional lead. Numbering is decorative (the H2 carries
 * the section name), so it stays in the faint text role.
 */
export function SectionHeading({
  id,
  index,
  label,
  title,
  lead,
}: {
  id: string;
  index: string;
  label: string;
  title: string;
  lead?: string;
}) {
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="text-[11px] font-medium tabular-nums text-agentos-subtle" aria-hidden="true">
          {index}
        </span>
        <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
        <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
          {label}
        </span>
      </div>
      <h2
        id={id}
        className="mt-6 max-w-[780px] text-balance text-[32px] font-semibold leading-[1.06] tracking-[-1.6px] text-agentos-ink sm:text-[44px]"
      >
        {title}
      </h2>
      {lead ? (
        <p className="mt-5 max-w-[600px] text-pretty text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          {lead}
        </p>
      ) : null}
    </>
  );
}
