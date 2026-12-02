import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FormEventHandler, InputHTMLAttributes, ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export interface SearchCategory {
  value: string;
  label: string;
}

interface SearchFieldProps {
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder: string;
  /** Category select, shown from the md breakpoint up. */
  categories?: SearchCategory[];
  categoryName?: string;
  /** Panel under the field, visible while the field has focus (recent searches, hints, results). */
  suggestions?: ReactNode;
  /** Extra attributes for the input (combobox roles, key and focus handlers). */
  inputProps?: Omit<InputHTMLAttributes<HTMLInputElement>, "name" | "value" | "defaultValue" | "onChange" | "placeholder" | "type" | "className">;
  action?: string;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  className?: string;
}

/** The big store search: optional category select, input, submit button. */
export function SearchField({
  name = "q",
  value,
  defaultValue,
  onValueChange,
  placeholder,
  categories,
  categoryName = "category",
  suggestions,
  inputProps,
  action,
  onSubmit,
  className
}: SearchFieldProps) {
  const t = useTranslations("ds");
  const inner = "-outline-offset-2";
  return (
    <form role="search" action={action} onSubmit={onSubmit} className={cx("group/search relative", className)}>
      <div className="flex h-12 overflow-hidden rounded-sm border border-border-strong bg-surface transition-colors duration-120 ease-standard focus-within:border-primary hover:border-primary">
        {categories?.length ? (
          <select
            name={categoryName}
            aria-label={t("allCategories")}
            className={cx("hidden w-44 shrink-0 cursor-pointer border-e border-border bg-surface-2 px-3 text-small text-text-2 md:block", inner)}
          >
            <option value="">{t("allCategories")}</option>
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        ) : null}
        <input
          {...inputProps}
          type="search"
          name={name}
          value={value}
          defaultValue={defaultValue}
          onChange={onValueChange ? (e) => onValueChange(e.target.value) : undefined}
          placeholder={placeholder}
          aria-label={t("search")}
          autoComplete="off"
          className={cx("w-full min-w-0 flex-1 bg-transparent px-4 text-body text-text placeholder:text-text-3", inner)}
        />
        <button
          type="submit"
          aria-label={t("search")}
          className={cx("inline-flex w-12 shrink-0 items-center justify-center bg-primary text-on-primary transition-colors duration-120 ease-standard hover:bg-primary-hover", inner)}
        >
          <Search className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      </div>
      {suggestions ? (
        <div className="absolute inset-x-0 top-full z-50 mt-1 hidden rounded-md border border-border bg-surface shadow-md group-focus-within/search:block">
          {suggestions}
        </div>
      ) : null}
    </form>
  );
}
