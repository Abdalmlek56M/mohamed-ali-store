import { cardClass } from "./Card";
import { ChevronDownIcon } from "./icons";

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
  embedUrl?: string;
}

interface FaqListProps {
  entries: FaqEntry[];
  videoTitle?: (question: string) => string;
  plain?: boolean;
}

/** Native `<details>` disclosure list for FAQs. */
export function FaqList({ entries, videoTitle, plain = false }: FaqListProps) {
  return (
    <div className={plain ? "flex flex-col" : "flex flex-col gap-2.5"}>
      {entries.map((entry) => (
        <details
          key={entry.id}
          className={`group ${plain ? "border-b border-line py-3 last:border-b-0" : cardClass({ padding: "sm" })}`}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
            <span>{entry.question}</span>
            <span
              aria-hidden="true"
              className="flex shrink-0 text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
            >
              <ChevronDownIcon size={16} />
            </span>
          </summary>
          <p className="mb-0 mt-3 whitespace-pre-line text-sm leading-7 text-muted">{entry.answer}</p>
          {entry.embedUrl ? (
            <iframe
              src={entry.embedUrl}
              title={videoTitle ? videoTitle(entry.question) : entry.question}
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
              className="mt-4 aspect-video w-full rounded-sm border-0"
            />
          ) : null}
        </details>
      ))}
    </div>
  );
}
