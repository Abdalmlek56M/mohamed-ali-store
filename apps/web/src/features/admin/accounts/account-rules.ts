/** Money accounts (cash drawer, InstaPay, wallet, bank): the form, its request and the total. Pure, so it is tested. */
import type { MoneyAccount, MoneyAccountRequest, MoneyTransferRequest } from "./accounts-api";
import { moneyInputPiastres } from "../kit/money-input-rules.ts";

export const ACCOUNT_KINDS = ["Cash", "InstaPay", "Wallet", "BankTransfer"] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export interface AccountForm {
  name: string;
  kind: AccountKind;
  openingBalance: string;
  isActive: boolean;
  sortOrder: string;
}

export const emptyAccountForm: AccountForm = { name: "", kind: "Cash", openingBalance: "0", isActive: true, sortOrder: "0" };

export const accountForm = (account: MoneyAccount): AccountForm => ({
  name: account.name,
  kind: ACCOUNT_KINDS.find((kind) => kind === account.kind) ?? "Cash",
  openingBalance: String(account.openingBalance),
  isActive: account.isActive,
  sortOrder: String(account.sortOrder)
});

/** The request: a new account has no row version; an edit sends the one it was loaded with (the kind is fixed at creation). */
export function accountRequest(form: AccountForm, rowVersion: number | null): MoneyAccountRequest {
  return {
    name: form.name.trim(), kind: form.kind, openingBalance: Number(form.openingBalance), isActive: form.isActive,
    sortOrder: Number(form.sortOrder), rowVersion
  };
}

export function accountFormValid(form: AccountForm): boolean {
  const name = form.name.trim();
  const sort = form.sortOrder.trim();
  const sortOrder = Number(sort);
  return name.length > 0 && name.length <= 60
    && moneyInputPiastres(form.openingBalance.trim() || "0") !== null
    && (sort === "" || /^-?\d+$/.test(sort)) && sortOrder >= -2147483648 && sortOrder <= 2147483647;
}

export interface TransferForm {
  from: string;
  to: string;
  amount: string;
  date: string;
  note: string;
}

export const emptyTransferForm = (today: string): TransferForm => ({ from: "", to: "", amount: "", date: today, note: "" });

/** Two different accounts, an amount above zero with at most two decimals, and a date. */
export function transferValid(form: TransferForm): boolean {
  return form.from !== "" && form.to !== "" && form.from !== form.to
    && (moneyInputPiastres(form.amount) ?? 0) > 0 && form.date !== "";
}

export function transferRequest(form: TransferForm): MoneyTransferRequest {
  return { fromAccountId: form.from, toAccountId: form.to, amount: Number(form.amount), date: form.date, note: form.note.trim() || null };
}

const MOVEMENT_SOURCES = ["Sale", "Refund", "Purchase", "Expense", "PartnerPayout", "CommissionPayout", "CommissionRecovery", "CapitalDeposit", "CapitalWithdrawal", "TransferIn", "TransferOut"] as const;
export type MovementSource = (typeof MOVEMENT_SOURCES)[number];

/** The message key of what produced a movement; a source this screen does not know reads as "other". */
export const movementSourceKey = (source: string): MovementSource | "other" => MOVEMENT_SOURCES.find((known) => known === source) ?? "other";

/** The balance of the accounts that are in use (a switched-off account is left out). */
export const activeBalance = (accounts: readonly Pick<MoneyAccount, "balance" | "isActive">[]) =>
  accounts.filter((account) => account.isActive).reduce((sum, account) => sum + account.balance, 0);
