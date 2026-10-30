/**
 * Splits a headline on an accent phrase and paints the phrase with the
 * violet → blue gradient. The DOM text stays byte-identical to `text`, so the
 * campaign copy is never altered for visual effect.
 */
export function Accent({ text, accent }: { text: string; accent: string }) {
  const index = text.indexOf(accent);
  if (index === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, index)}
      <span className="ag-grad">{accent}</span>
      {text.slice(index + accent.length)}
    </>
  );
}

/**
 * Renders a full sentence from the brief, keeping its exact text: the clause
 * before the first colon is emphasised, the colon stays part of the sentence.
 */
export function SplitLead({ text }: { text: string }) {
  const split = text.indexOf(': ');
  if (split === -1) return <>{text}</>;

  return (
    <>
      <strong className="ag-lead-strong">{text.slice(0, split + 1)}</strong> {text.slice(split + 2)}
    </>
  );
}
