import type { FaqEntry } from "@/lib/faqs";

export interface FaqSource {
  id: string;
  questionAr: string;
  questionEn: string;
  answerAr: string;
  answerEn: string;
  topic: string | null;
  scope: string;
  youTubeEmbedUrl: string | null;
}

export interface FaqGroup {
  /** `null` for the questions without a topic. */
  topic: string | null;
  entries: FaqEntry[];
}

const YOUTUBE_HOSTS = new Set(["www.youtube.com", "youtube.com", "www.youtube-nocookie.com"]);
const WARRANTY_PATTERN = /ضمان|warranty/i;

/** Known Arabic FAQ topic labels mapped to English until the API stores a separate `topicEn` field. */
const ARABIC_TOPIC_EN: Record<string, string> = {
  الشحن: "Shipping",
  "الشحن والتوصيل": "Shipping & Delivery",
  الاستلام: "Store Pickup",
  القطع: "Parts",
  الدفع: "Payment",
  الاسترجاع: "Returns",
  الاستبدال: "Exchanges",
  التجميعات: "Builds",
  الضمان: "Warranty",
  عام: "General"
};

/** Localizes known Arabic FAQ topic names for English pages; passes custom topics through as-is. */
export function displayFaqTopic(topic: string | null, english: boolean): string | null {
  if (!topic) return null;
  if (!english) return topic;
  return ARABIC_TOPIC_EN[topic] ?? topic;
}

/** True when a FAQ item is about warranty or warranty lookup (hidden while customer warranty is switched off). */
export function isWarrantyFaq(faq: Pick<FaqSource, "topic" | "questionAr" | "questionEn" | "answerAr" | "answerEn">): boolean {
  return WARRANTY_PATTERN.test([faq.topic, faq.questionAr, faq.questionEn, faq.answerAr, faq.answerEn].filter(Boolean).join(" "));
}

/** The privacy-friendly embed address of a YouTube embed link; `null` for anything else (no other site is ever framed). */
export function privacyEmbedUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !YOUTUBE_HOSTS.has(parsed.hostname) || !parsed.pathname.startsWith("/embed/")) return null;
    return `https://www.youtube-nocookie.com${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/** The help page's FAQs (the general ones, in the given order) grouped by topic, in the visitor's language; topic-less ones form the last group. */
export function groupFaqs(faqs: readonly FaqSource[], english: boolean, warrantyVisible = true): FaqGroup[] {
  const groups = new Map<string | null, FaqEntry[]>();
  for (const faq of faqs.filter((item) => item.scope === "General" && (warrantyVisible || !isWarrantyFaq(item)))) {
    const topic = displayFaqTopic(faq.topic?.trim() || null, english);
    const embedUrl = privacyEmbedUrl(faq.youTubeEmbedUrl);
    const entry: FaqEntry = {
      id: faq.id,
      question: english && faq.questionEn ? faq.questionEn : faq.questionAr,
      answer: english && faq.answerEn ? faq.answerEn : faq.answerAr,
      ...(embedUrl ? { embedUrl } : {})
    };
    groups.set(topic, [...(groups.get(topic) ?? []), entry]);
  }
  const named = [...groups].filter(([topic]) => topic !== null).map(([topic, entries]) => ({ topic, entries }));
  const unnamed = groups.get(null);
  return unnamed ? [...named, { topic: null, entries: unnamed }] : named;
}
