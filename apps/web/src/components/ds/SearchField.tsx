import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FormEventHandler, InputHTMLAttributes, ReactNode } from "react";
import { cx } from "./variants";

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
      <div className="flex h-11 items-center overflow-hidden rounded-full border border-border bg-surface-2/80 p-1 transition-[border-color,background-color,box-shadow] duration-300 ease-standard hover:border-border-strong focus-within:border-primary focus-within:bg-surface focus-within:ring-4 focus-within:ring-primary/15">
        {categories?.length ? (
          <select
            name={categoryName}
            aria-label={t("allCategories")}
            className={cx("hidden h-full w-40 shrink-0 cursor-pointer border-e border-border/70 bg-transparent px-3 text-small font-medium text-text-2 md:block", inner)}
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
          className={cx("h-full w-full min-w-0 flex-1 bg-transparent px-4 text-body text-text placeholder:text-text-3 focus:outline-none", inner)}
        />
        <button
          type="submit"
          aria-label={t("search")}
          className={cx("inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary shadow-xs transition-[background-color,transform] duration-200 ease-standard hover:bg-primary-hover active:scale-95", inner)}
        >
          <Search className="size-4" strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      {suggestions ? (
        <div className="absolute inset-x-0 top-full z-50 mt-2 hidden overflow-hidden rounded-md border border-border/80 bg-surface shadow-lg group-focus-within/search:block">
          {suggestions}
        </div>
      ) : null}
    </form>
  );
}
