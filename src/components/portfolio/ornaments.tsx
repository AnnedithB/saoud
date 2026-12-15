/** Italicises one accent word of a heading (Fraunces italic), leaving the plain text intact. */
export function Accent({ text, word }: { text: string; word: string }) {
  const i = text.indexOf(word);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <em className="pf-it">{word}</em>
      {text.slice(i + word.length)}
    </>
  );
}
