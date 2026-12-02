"use client";

import { Bell, CheckCheck, MessageSquare, Package } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { IconButton } from "@/components/ds/IconButton";
import { Skeleton } from "@/components/ds/Skeleton";
import { usePopover } from "@/components/ds/use-popover";
import { useSession } from "@/features/auth/use-session";
import { Link } from "@/i18n/navigation";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { formatDateTime } from "@/lib/format";
import { groupNotificationsByDay } from "./notification-groups-rules";
import { notificationHref, notificationText } from "./notification-rules";

type Feed = Schemas["CustomerNotificationFeed"];
type Entry = Schemas["CustomerNotificationView"];

const fetchFeed = () => required(unwrap(browserApi().GET("/api/v1/account/notifications")));

/** Header notification bell, rendered for signed-in customers. */
export function NotificationBell() {
  const session = useSession();
  return session.status === "signedIn" ? <BellControl /> : null;
}

function BellControl() {
  const t = useTranslations("notifications");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const { open, setOpen, rootRef, panelId } = usePopover();

  const refresh = useCallback(
    () =>
      fetchFeed().then(
        (next) => {
          setFeed(next);
          setFailed(false);
        },
        () => setFailed(true)
      ),
    []
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function togglePanel() {
    const next = !open;
    if (next) void refresh();
    setOpen(next);
  }

  async function markAllRead() {
    await unwrap(browserApi().POST("/api/v1/account/notifications/read-all")).catch(() => undefined);
    await refresh();
  }

  function opened(entry: Entry) {
    setOpen(false);
    if (entry.read) return;
    void unwrap(browserApi().POST("/api/v1/account/notifications/{id}/read", { params: { path: { id: entry.id } } }))
      .catch(() => undefined)
      .then(refresh);
  }

  const unread = feed?.unreadCount ?? 0;

  return (
    <div ref={rootRef} className="relative inline-flex">
      <IconButton
        icon={Bell}
        label={unread > 0 ? t("bellUnread", { count: unread }) : t("bell")}
        count={unread > 0 ? unread : undefined}
        variant="ghost"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={panelId}
        onClick={togglePanel}
      />

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={t("title")}
          className="absolute end-0 top-full z-50 mt-2 flex max-h-[70vh] w-80 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-md border border-border bg-surface text-text shadow-lg animate-pop sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-h4 text-text">{t("title")}</h2>
              {unread > 0 ? <Badge tone="brand">{unread}</Badge> : null}
            </div>
            {unread > 0 ? (
              <Button variant="ghost" size="sm" iconStart={CheckCheck} onClick={() => void markAllRead()}>
                {t("markAll")}
              </Button>
            ) : null}
          </div>
          <div className="flex-1 overflow-y-auto">
            <NotificationList
              feed={feed}
              failed={failed}
              onOpenEntry={opened}
              onRetry={() => void refresh()}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function NotificationList({
  feed,
  failed,
  onOpenEntry,
  onRetry
}: {
  feed: Feed | null;
  failed: boolean;
  onOpenEntry: (entry: Entry) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const groups = feed ? groupNotificationsByDay(feed.items) : [];

  if (failed && !feed) {
    return (
      <div className="p-3">
        <Alert
          tone="danger"
          action={
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("retry")}
            </Button>
          }
        >
          {t("failed")}
        </Alert>
      </div>
    );
  }

  if (!feed) {
    return (
      <div className="flex flex-col gap-3 p-3">
        <Skeleton variant="row" />
        <Skeleton variant="row" />
        <Skeleton variant="row" />
      </div>
    );
  }

  if (feed.items.length === 0) {
    return (
      <div className="p-3">
        <EmptyState icon={Bell} title={t("empty")} />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {groups.map((group) => (
        <section key={group.bucket} className="flex flex-col">
          <div className="sticky top-0 z-10 border-b border-border bg-surface-2 px-4 py-2 text-caption font-semibold text-text-3">
            {t(`groups.${group.bucket}`)}
          </div>
          <ul className="flex flex-col">
            {group.items.map((entry) => {
              const text = notificationText(entry);
              const href = notificationHref(entry);
              const Icon = href?.startsWith("/account/orders") ? Package : href?.startsWith("/account/requests") ? MessageSquare : Bell;
              const rowClass = `flex w-full items-start gap-3 border-b border-border px-4 py-3 text-start transition-colors duration-120 ease-standard ${
                entry.read
                  ? "bg-surface hover:bg-surface-2"
                  : "bg-primary-soft/35 hover:bg-primary-soft/60"
              }`;
              const content = (
                <>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md ${
                      entry.read ? "bg-surface-3 text-text-3" : "bg-primary-soft text-link"
                    }`}
                  >
                    <Icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span dir="auto" className={`text-small leading-snug [unicode-bidi:plaintext] ${entry.read ? "font-normal text-text-2" : "font-semibold text-text"}`}>
                      {entry.read ? null : <span className="sr-only">{t("unread")} </span>}
                      {t(text.key, text.values)}
                    </span>
                    <span dir="ltr" className="font-price text-start text-caption tabular-nums text-text-3">
                      {formatDateTime(entry.createdAtUtc, locale)}
                    </span>
                  </span>
                  {entry.read ? null : <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-xs bg-primary" />}
                </>
              );

              return (
                <li key={entry.id}>
                  {href ? (
                    <Link href={href} onClick={() => onOpenEntry(entry)} className={rowClass}>
                      {content}
                    </Link>
                  ) : (
                    <div className={rowClass}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
