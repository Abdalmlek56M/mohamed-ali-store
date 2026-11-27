"use client";

import { Bell } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { EmptyState } from "@/components/ds/EmptyState";
import { IconButton } from "@/components/ds/IconButton";
import { Skeleton } from "@/components/ds/Skeleton";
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
  const [open, setOpen] = useState(false);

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

  function openPanel() {
    void refresh();
    setOpen(true);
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
    <>
      <IconButton
        icon={Bell}
        label={unread > 0 ? t("bellUnread", { count: unread }) : t("bell")}
        count={unread > 0 ? unread : undefined}
        variant="ghost"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={openPanel}
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={t("title")}
        side="end"
        footer={
          unread > 0 ? (
            <Button variant="outline" size="sm" onClick={() => void markAllRead()} fullWidth>
              {t("markAll")}
            </Button>
          ) : undefined
        }
      >
        <NotificationList
          feed={feed}
          failed={failed}
          onOpenEntry={opened}
          onRetry={() => void refresh()}
        />
      </Drawer>
    </>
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
    );
  }

  if (!feed) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton variant="row" />
        <Skeleton variant="row" />
        <Skeleton variant="row" />
      </div>
    );
  }

  if (feed.items.length === 0) {
    return <EmptyState icon={Bell} title={t("empty")} />;
  }

  return (
    <div className="-m-4 flex flex-col">
      {groups.map((group) => (
        <section key={group.bucket} className="flex flex-col">
          <div className="sticky top-0 z-10 border-b border-border bg-surface-2 px-4 py-2 text-caption font-semibold text-text-3">
            {t(`groups.${group.bucket}`)}
          </div>
          <ul className="flex flex-col">
            {group.items.map((entry) => {
              const text = notificationText(entry);
              const href = notificationHref(entry);
              const rowClass = `flex w-full flex-col gap-1 border-b border-border border-s-2 px-4 py-3 text-start transition-colors duration-120 ease-standard ${
                entry.read
                  ? "border-s-transparent bg-surface text-text-2 hover:bg-surface-2"
                  : "border-s-primary bg-primary-soft/50 text-text hover:bg-primary-soft"
              }`;
              const content = (
                <>
                  <span dir="auto" className={`text-body [unicode-bidi:plaintext] ${entry.read ? "font-normal" : "font-semibold"}`}>
                    {entry.read ? null : <span className="sr-only">{t("unread")} </span>}
                    {t(text.key, text.values)}
                  </span>
                  <span dir="ltr" className="font-price text-start text-caption text-text-3">
                    {formatDateTime(entry.createdAtUtc, locale)}
                  </span>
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
