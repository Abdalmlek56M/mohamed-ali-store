"use client";

import { Inbox, MessageSquarePlus, MessagesSquare } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Price } from "@/components/ds/Price";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchRequests } from "./account-api";
import { requestBadgeTone, requestItemName, requestStatusKey, requestTypeKey } from "./account-labels";
import { LoadBoundary, ListEmpty } from "./LoadBoundary";
import { PageHeader } from "./PageHeader";

type Request = Awaited<ReturnType<typeof fetchRequests>>[number];

function RequestCard({ request }: { request: Request }) {
  const t = useTranslations("account.requests");
  const locale = useLocale();
  const status = requestStatusKey(request.status);
  const subject = request.subject || requestItemName(request.item);

  return (
    <li className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-display text-h4 text-text">{t(`type.${requestTypeKey(request.type)}`)}</h3>
          <p className="text-small text-text-3">
            <bdi dir="ltr" className="font-price tabular-nums">{request.code}</bdi> · {formatDate(request.createdAtUtc, locale)}
          </p>
        </div>
        <Badge tone={requestBadgeTone(status)}>{t(`status.${status}`)}</Badge>
      </div>
      {subject ? (
        <p dir="auto" className="text-body font-medium text-text [unicode-bidi:isolate]">{subject}</p>
      ) : null}
      {request.message ? (
        <p dir="auto" className="whitespace-pre-wrap rounded-sm bg-surface-2 p-3 text-body text-text-2 [unicode-bidi:isolate]">{request.message}</p>
      ) : null}
      {request.offerAmount !== null ? (
        <div className="flex items-center gap-3">
          <span className="text-small text-text-3">{t("offerLabel")}</span>
          <Price amount={request.offerAmount} size="sm" />
        </div>
      ) : null}
      {request.reply ? (
        <div className="flex flex-col gap-1.5 rounded-sm border border-primary/30 bg-primary-soft p-3">
          <span className="flex items-center gap-2 text-small font-semibold text-link">
            <MessagesSquare className="size-4" aria-hidden="true" />
            {t("reply")}
            {request.repliedAtUtc ? <span className="font-normal text-text-3">· {formatDate(request.repliedAtUtc, locale)}</span> : null}
          </span>
          <p dir="auto" className="whitespace-pre-wrap text-body text-text [unicode-bidi:isolate]">{request.reply}</p>
        </div>
      ) : null}
    </li>
  );
}

/** "Requests": the customer's own requests (contact, part request, back-in-stock ...) with where each stands and the store's reply. */
export function RequestsList() {
  const t = useTranslations("account.requests");
  const { state, reload } = useLoad(fetchRequests);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("title")}
        action={<Button href="/feedback" variant="outline" size="sm" iconStart={MessageSquarePlus}>{t("write")}</Button>}
      />
      <LoadBoundary state={state} reload={reload}>
        {(requests) =>
          requests.length === 0 ? (
            <ListEmpty icon={Inbox} message={t("empty")} hint={t("emptyHint")} />
          ) : (
            <ul className="flex flex-col gap-3">
              {requests.map((request) => (
                <RequestCard key={request.code} request={request} />
              ))}
            </ul>
          )
        }
      </LoadBoundary>
    </div>
  );
}
