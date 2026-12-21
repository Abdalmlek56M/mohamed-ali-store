import type { Messages } from "next-intl";

/** Only staff and the development kit need the full client dictionary. Never mutate getMessages(). */
export function storefrontMessages(messages: Messages): Partial<Messages> {
  const result: Partial<Messages> = { ...messages };
  delete result.admin;
  delete result.cashier;
  delete result.kit;
  return result;
}
