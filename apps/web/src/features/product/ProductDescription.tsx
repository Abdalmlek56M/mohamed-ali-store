import { descriptionParagraphs } from "./description";

/** The owner's description of the item, in readable paragraphs (at most 72 characters wide). */
export function ProductDescription({ text }: { text: string }) {
  return (
    <div className="flex max-w-prose flex-col gap-3">
      {descriptionParagraphs(text).map((paragraph, index) => (
        <p key={index} dir="auto" className="whitespace-pre-line text-body-lg text-text [overflow-wrap:anywhere]">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
