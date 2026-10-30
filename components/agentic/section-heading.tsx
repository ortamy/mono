import { Accent } from './typography';

interface SectionHeadingProps {
  /** Id of the rendered <h2>, referenced by the section's aria-labelledby. */
  id: string;
  index: string;
  label: string;
  title: string;
  accent?: string;
  lead?: string;
}

/** Shared section header: mono eyebrow with index, display title, lead. */
export default function SectionHeading({ id, index, label, title, accent, lead }: SectionHeadingProps) {
  return (
    <>
      <p className="ag-eyebrow">
        <span className="ag-eyebrow-num">{index}</span>
        <span className="ag-eyebrow-line" aria-hidden="true" />
        <span>{label}</span>
      </p>
      <h2 id={id} className="ag-h2">
        {accent ? <Accent text={title} accent={accent} /> : title}
      </h2>
      {lead ? <p className="ag-lead">{lead}</p> : null}
    </>
  );
}
