/**
 * Renders a full sentence from the campaign brief unchanged: the clause before
 * the first colon is emphasised, the colon stays part of the sentence. The DOM
 * text remains byte-identical to the source copy.
 */
export function SplitLead({ text }: { text: string }) {
  const split = text.indexOf(': ');
  if (split === -1) return <>{text}</>;

  return (
    <>
      <strong className="font-semibold text-agentos-ink">{text.slice(0, split + 1)}</strong>{' '}
      {text.slice(split + 2)}
    </>
  );
}
