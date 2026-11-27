"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { useRouter } from "@/i18n/navigation";

/** Quick catalog search form for the 404 page. */
export function NotFoundSearch() {
  const t = useTranslations("notFound");
  const router = useRouter();
  const [query, setQuery] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/products?search=${encodeURIComponent(trimmed)}` : "/products");
  }

  return (
    <form onSubmit={submit} role="search" className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
      <TextField
        label={t("searchLabel")}
        hideLabel
        type="search"
        startIcon={Search}
        placeholder={t("searchPlaceholder")}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        wrapperClassName="flex-1"
      />
      <Button type="submit" variant="primary">
        {t("searchButton")}
      </Button>
    </form>
  );
}
