import { warrantyStatusKey } from "@/features/account/account-labels";
import { OfferDetails } from "../product/OfferDetails";
import { getLocale, getTranslations } from "next-intl/server";
import type { Schemas } from "@mas/api-client";
import { parseCondition } from "@/lib/condition";
import { formatAmount, formatDateNumeric, joinValues } from "@/lib/format";
import { InvoiceSerials } from "./InvoiceSerials";
import { shapeLines, type InvoiceRow, type UnitFacts } from "./invoice-lines";

const CELL = "border border-border px-2 py-2";
const CENTER = `${CELL} text-center tabular-nums`;
const MONEY = `${CELL} whitespace-nowrap text-end tabular-nums`;
/** Column widths in pixels; the item column takes what is left. */
const WIDTHS = [36, null, 78, 112, 50, 94, 100];

/** The name, then one quiet line: the part type, and serial number(s). */
function ItemCell({ facts, offer }: { facts: UnitFacts; offer?: InvoiceRow["offer"] }) {
  return (
    <td className={CELL}>
      <div className="flex flex-col gap-0.5">
        <span dir="auto" className="text-start font-bold [overflow-wrap:anywhere] [unicode-bidi:isolate]">{facts.name}</span>
        <span className="flex flex-wrap gap-x-2.5 text-[11px] text-text-2">
          {facts.category ? <span>{facts.category}</span> : null}
        </span>
        {offer ? <OfferDetails line={offer} /> : null}
        <InvoiceSerials facts={facts} />
      </div>
    </td>
  );
}

async function ConditionCell({ conditions }: { conditions: string[] }) {
  const t = await getTranslations("common.condition");
  const locale = await getLocale();
  const labels = conditions.map((value) => {
    const condition = parseCondition(value);
    return condition ? t(condition) : null;
  });
  return <td className={`${CELL} text-center text-xs`}>{joinValues(labels, locale)}</td>;
}

async function WarrantyCell({ warranties }: { warranties: UnitFacts["warranties"] }) {
  const t = await getTranslations("invoice");
  const statusLabel = await getTranslations("account.warranties.status");
  return (
    <td data-warranty={warranties.length ? t("warranty") : ""} className={`${CELL} text-xs`}>
      {warranties.length ? warranties.map((warranty, index) => {
        const status = warrantyStatusKey(warranty.status ?? "");
        return (
        <span key={index} className="flex flex-col">
          {warranty.label ? <span>{warranty.label}</span> : null}
          {status ? <strong>{statusLabel(status)}</strong> : null}
          {warranty.status !== "Void" && warranty.endsAtUtc ? <span className="text-[11px] text-text-2">{t("until", { date: formatDateNumeric(warranty.endsAtUtc) })}</span> : null}
        </span>
        );
      }) : <span className="text-text-2">—</span>}
    </td>
  );
}

async function ItemRows({ row, showWarranty }: { showWarranty: boolean; row: Extract<InvoiceRow, { kind: "item" }> }) {
  const t = await getTranslations("invoice");
  return (
    <tbody className="break-inside-avoid">
      <tr className="align-top">
        <td className={`${CENTER} text-text-2`}>{row.no}</td>
        <ItemCell facts={row} offer={row.offer} />
        <ConditionCell conditions={row.conditions} />
        {showWarranty ? <WarrantyCell warranties={row.warranties} /> : null}
        <td data-label={t("qty")} className={CENTER}>{row.quantity}</td>
        <td data-label={t("price")} className={MONEY}>{formatAmount(row.unitPrice)}</td>
        <td data-label={t("lineTotal")} className={`${MONEY} font-bold`}>{formatAmount(row.lineTotal)}</td>
      </tr>
    </tbody>
  );
}

/** A build: its name across the table, each part with its condition and warranty (priced as one), and the build's subtotal. */
async function BuildRows({ row, showWarranty }: { showWarranty: boolean; row: Extract<InvoiceRow, { kind: "build" }> }) {
  const t = await getTranslations("invoice");
  const band = "bg-surface-2 font-bold [print-color-adjust:exact]";
  return (
    <tbody className="break-inside-avoid border-y-2 border-text">
      <tr className={`${band} break-after-avoid`}>
        <td className={CENTER}>{row.no}</td>
        <th scope="rowgroup" colSpan={showWarranty ? 6 : 5} className={`${CELL} text-start`}>
          {row.name ? <>{t("build")}: <bdi>{row.name}</bdi></> : t("build")}
          {row.offer ? <OfferDetails line={row.offer} /> : null}
        </th>
      </tr>
      {row.parts.map((part, index) => (
        <tr key={index} className="break-inside-avoid align-top">
          <td className={`${CENTER} text-[11px] text-text-2`}><bdi dir="ltr">{row.no}.{index + 1}</bdi></td>
          <ItemCell facts={part} />
          <ConditionCell conditions={part.conditions} />
          {showWarranty ? <WarrantyCell warranties={part.warranties} /> : null}
          <td data-label={t("qty")} className={CENTER}>{part.quantity}</td>
          {index === 0 ? (
            <td rowSpan={row.parts.length} colSpan={2} className={`${CELL} text-center align-middle text-xs text-text-2`}>{t("inBuild")}</td>
          ) : null}
        </tr>
      ))}
      <tr className={`${band} break-before-avoid`}>
        <td className={CELL} />
        <th scope="row" colSpan={showWarranty ? 3 : 2} className={`${CELL} text-start`}>{t("buildTotal")}</th>
        <td data-label={t("qty")} className={CENTER}>{row.quantity}</td>
        <td data-label={t("price")} className={MONEY}>{formatAmount(row.unitPrice)}</td>
        <td data-label={t("lineTotal")} className={`${MONEY} font-bold`}>{formatAmount(row.lineTotal)}</td>
      </tr>
    </tbody>
  );
}

/**
 * The invoice's table: number, item, condition, warranty, quantity, unit price and total. Its header repeats on every printed page and a
 * row (or a whole build, when it fits a page) is never cut between two pages.
 */
export async function InvoiceLines({ lines, showWarranty }: { showWarranty: boolean; lines: Schemas["InvoiceLineView"][] }) {
  const t = await getTranslations("invoice");
  const columns = (["no", "item", "condition", "warranty", "qty", "price", "lineTotal"] as const)
    .map((key, index) => ({ key, width: WIDTHS[index], align: index === 1 || index === 3 ? "text-start" : index >= 5 ? "text-end" : "text-center" }))
    .filter(({ key }) => showWarranty || key !== "warranty");

  return (
    <table className="w-full table-fixed border-collapse text-[13px]">
      <colgroup>
        {columns.map(({ key, width }) => <col key={key} style={width ? { width } : undefined} />)}
      </colgroup>
      <thead>
        <tr className="bg-bar text-on-bar [print-color-adjust:exact] print:bg-surface-2 print:text-text">
          {columns.map(({ key, align }) => (
            <th key={key} scope="col" className={`border border-bar px-2 py-2 text-xs font-bold print:border-text ${align}`}>{t(key)}</th>
          ))}
        </tr>
      </thead>
      {shapeLines(lines).map((row) => (row.kind === "build" ? <BuildRows key={row.no} showWarranty={showWarranty} row={row} /> : <ItemRows key={row.no} showWarranty={showWarranty} row={row} />))}
    </table>
  );
}
