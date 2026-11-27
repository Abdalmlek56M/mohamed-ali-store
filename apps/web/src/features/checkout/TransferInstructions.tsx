/** The store's own words on how to pay by transfer; plain text (React escapes it), line breaks kept. */
export function TransferInstructions({ text }: { text: string }) {
  return (
    <p dir="auto" className="whitespace-pre-line">
      {text}
    </p>
  );
}
