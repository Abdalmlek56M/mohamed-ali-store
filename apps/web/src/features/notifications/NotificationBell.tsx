"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { Button, IconButton } from "@/components/ui/Button";
import { CountBadge } from "@/components/ui/CountBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBlock } from "@/components/ui/ErrorBlock";
import { BellIcon, CloseIcon } from "@/components/ui/icons";
import { SkeletonRows } from "@/components/ui/Skeleton";
import { useSession } from "@/features/auth/use-session";
import { Link } from "@/i18n/navigation";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { formatDateTime } from "@/lib/format";
import { groupNotificationsByDay } from "./notification-groups-rules";
import { notificationHref, notificationText, unreadBadge } from "./notification-rules";

type Feed = Schemas["CustomerNotificationFeed"];
type Entry = Schemas["CustomerNotificationView"];

const fetchFeed = () => required(unwrap(browserApi().GET("/api/v1/account/notifications")));

/** Header notification bell (`brief.md §4.1`), rendered for signed-in customers. */
export function NotificationBell() {
  const session = useSession();
  return session.status === "signedIn" ? <Bell /> : null;
}

/**
 * Counter Notification Bell (`brief.md §4.1`):
 * Opens a full-height panel on the `end` side (`420px`) on desktop, and full screen (`100dvh`) on phone.
 * Rows grouped by `"اليوم"` / `"أمس"` / `"أقدم"`, unread rows marked by a solid `--blue` bar at `start`,
 * `"تعليم الكل كمقروء"` at the top — NO dropdown card, NO circular icons.
 */
function Bell() {
  const t = useTranslations("notifications");
  const tc = useTranslations("common");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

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
  const badge = unreadBadge(unread);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={openPanel}
        aria-label={unread > 0 ? t("bellUnread", { count: unread }) : t("bell")}
        className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-sm border-2 border-transparent text-fg transition-colors duration-150 hover:border-line-strong hover:bg-panel-raised"
      >
        <BellIcon size={19} />
        {badge ? <CountBadge>{badge}</CountBadge> : null}
      </button>

      <dialog
        ref={dialogRef}
        aria-label={t("title")}
        data-sheet="side"
        data-edge="end"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-panel p-0 text-fg backdrop:bg-black/70 md:inset-y-0 md:end-0 md:start-auto md:w-[420px] md:border-s-2 md:border-line-strong"
      >
        {open ? (
          <NotificationPanelContent
            feed={feed}
            failed={failed}
            closeLabel={tc("close")}
            onClose={() => setOpen(false)}
            onMarkAllRead={() => void markAllRead()}
            onOpenEntry={opened}
            onRetry={() => void refresh()}
          />
        ) : null}
      </dialog>
    </>
  );
}

export interface NotificationPanelContentProps {
  feed: Feed | null;
  failed: boolean;
  now?: Date;
  closeLabel: string;
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenEntry: (entry: Entry) => void;
  onRetry: () => void;
}

/** Exported panel body so `/[locale]/kit` showcases the exact grouped notification feed in both themes & directions. */
export function NotificationPanelContent({
  feed,
  failed,
  now,
  closeLabel,
  onClose,
  onMarkAllRead,
  onOpenEntry,
  onRetry
}: NotificationPanelContentProps) {
  const t = useTranslations("notifications");
  const locale = useLocale();
  const unread = feed?.unreadCount ?? 0;
  const groups = feed ? groupNotificationsByDay(feed.items, now) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="m-0 type-section-title text-fg">{t("title")}</h2>
          {unread > 0 ? (
            <Button variant="tertiary" size="sm" onClick={onMarkAllRead}>
              {t("markAll")}
            </Button>
          ) : null}
        </div>
        <IconButton icon={CloseIcon} label={closeLabel} variant="secondary" size="md" onClick={onClose} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        {failed && !feed ? (
          <div className="p-4">
            <ErrorBlock message={t("failed")} retryLabel={t("retry")} onRetry={onRetry} />
          </div>
        ) : !feed ? (
          <div className="px-4 py-3">
            <SkeletonRows rows={3} />
          </div>
        ) : feed.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title={t("empty")} />
          </div>
        ) : (
          <div className="flex flex-col">
            {groups.map((group) => (
              <section key={group.bucket} className="flex flex-col">
                <div className="sticky top-0 z-10 border-b border-line bg-canvas/95 px-4 py-2 text-xs font-extrabold text-muted">
                  {t(`groups.${group.bucket}`)}
                </div>
                <ul className="m-0 flex list-none flex-col p-0">
                  {group.items.map((entry) => {
                    const text = notificationText(entry);
                    const href = notificationHref(entry);
                    const rowClass = `flex w-full flex-col gap-1 border-b border-line px-4 py-3 text-start transition-colors duration-150 ${
                      entry.read
                        ? "border-s-[3px] border-s-transparent bg-panel text-muted hover:bg-panel-raised"
                        : "border-s-[3px] border-s-blue bg-panel-raised text-fg hover:bg-blue-soft"
                    }`;
                    const content = (
                      <>
                        <span dir="auto" className={`text-sm leading-snug [unicode-bidi:plaintext] ${entry.read ? "font-medium" : "font-extrabold"}`}>
                          {entry.read ? null : <span className="sr-only">{t("unread")} </span>}
                          {t(text.key, text.values)}
                        </span>
                        <span dir="ltr" className="price-num text-start text-xs text-muted">
                          {formatDateTime(entry.createdAtUtc, locale)}
                        </span>
                      </>
                    );

                    return (
                      <li key={entry.id}>
                        {href ? (
                          <Link href={href} onClick={() => onOpenEntry(entry)} className={`${rowClass} no-underline`}>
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
        )}
      </div>
    </div>
  );
}
