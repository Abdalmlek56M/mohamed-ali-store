"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { unwrap } from "@mas/api-client";
import { Eye, Heart, ThumbsUp } from "lucide-react";
import { buttonClass } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { loginHref } from "@/features/auth/auth-rules";
import { useSession } from "@/features/auth/use-session";
import { usePathname, useRouter } from "@/i18n/navigation";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { isOn, toggled, type ReactionKind, type Reactions } from "./reaction-rules";

/** Sends the reaction to the API: pressing it again takes it back. Both calls are idempotent and answer with the new counts. */
function send(token: string, kind: ReactionKind, remove: boolean): Promise<Reactions> {
  const params = { params: { path: { token, kind } } };
  const api = browserApi();
  return required(unwrap(remove ? api.DELETE("/api/v1/builder/saved/{token}/reactions/{kind}", params) : api.PUT("/api/v1/builder/saved/{token}/reactions/{kind}", params)));
}

/**
 * A heart (it goes to the favourites) and a like on a shared build, each with its count, and beside them how many visitors opened it. A visitor who is not signed in is taken to sign in
 * first; a failed save flips the button back and says so. The server's answer replaces the counts the screen guessed.
 */
export function BuildReactions({ token, initial }: { token: string; initial: Reactions }) {
  const t = useTranslations("reactions");
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [reactions, setReactions] = useState(initial);
  const [failed, setFailed] = useState(false);

  async function press(kind: ReactionKind) {
    if (session.status === "loading") return;
    if (session.status === "signedOut") {
      router.push(loginHref(pathname));
      return;
    }
    const before = reactions;
    setFailed(false);
    setReactions(toggled(before, kind));
    try {
      setReactions(await send(token, kind, isOn(before, kind)));
    } catch {
      setReactions(before);
      setFailed(true);
    }
  }

  const buttons = [
    { kind: "Heart" as const, icon: Heart, count: reactions.hearts, on: reactions.hearted, label: t(reactions.hearted ? "heartRemove" : "heartAdd"), tone: "text-sale" },
    { kind: "Like" as const, icon: ThumbsUp, count: reactions.likes, on: reactions.liked, label: t(reactions.liked ? "likeRemove" : "likeAdd"), tone: "text-link" }
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span title={t("views", { count: reactions.views })} className="inline-flex h-8 items-center gap-1.5 px-2 text-small text-text-2">
        <Eye className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        <bdi className="font-price tabular-nums" aria-hidden="true">{reactions.views}</bdi>
        <span className="sr-only">{t("views", { count: reactions.views })}</span>
      </span>
      {buttons.map(({ kind, icon: ReactionIcon, count, on, label, tone }) => (
        <button
          key={kind}
          type="button"
          aria-label={label}
          aria-pressed={on}
          title={session.status === "signedOut" ? t("signIn") : label}
          onClick={() => void press(kind)}
          className={buttonClass("outline", "sm", false, cx(on && tone))}
        >
          <ReactionIcon className={cx("size-4", on && "fill-current")} strokeWidth={ICON_STROKE} aria-hidden="true" />
          <bdi className="font-price tabular-nums">{count}</bdi>
        </button>
      ))}
      {failed ? (
        <span role="alert" className="text-small text-danger">
          {t("failed")}
        </span>
      ) : null}
    </div>
  );
}
