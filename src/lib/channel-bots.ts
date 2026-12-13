export const CHANNEL_BOT_MIN_QUANTITY = 600;
export const CHANNEL_BOT_UNIT_PRICE = 0.05;
export const CHANNEL_BOT_MIN_DEPOSIT = 30;
export const CHANNEL_BOT_PACKAGES = [600, 1000, 2000, 5000, 10000] as const;

export function channelBotFunding(price: number, balance: number, minimum = CHANNEL_BOT_MIN_DEPOSIT): number {
  const shortfall = Math.round((price - balance) * 100) / 100;
  return shortfall > 0 ? Math.max(minimum, shortfall) : 0;
}

export function channelBotPrice(quantity: number): number {
  if (!Number.isInteger(quantity) || quantity < CHANNEL_BOT_MIN_QUANTITY) {
    throw new Error(`Minimum order is ${CHANNEL_BOT_MIN_QUANTITY} bots`);
  }
  return Math.round(quantity * CHANNEL_BOT_UNIT_PRICE * 100) / 100;
}

export function normalizeChannel(input: string): string | null {
  const value = input.trim();
  const username = value.match(/^@([A-Za-z0-9_]{5,32})$/)?.[1]
    ?? value.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([A-Za-z0-9_]{5,32})\/?$/i)?.[1];
  return username ? `@${username}` : null;
}

export type VerifiedTelegramChannel = {
  id: string;
  title: string;
  username: string;
};

export function verifyTelegramChannel(chat: unknown, input: string): VerifiedTelegramChannel | null {
  const channel = normalizeChannel(input);
  if (!channel || !chat || typeof chat !== "object") return null;
  const candidate = chat as Record<string, unknown>;
  const id = candidate["id"];
  const title = candidate["title"];
  const username = candidate["username"];
  if (candidate["type"] !== "channel" || typeof title !== "string" || !title.trim() || typeof username !== "string") return null;
  if (`@${username}`.toLowerCase() !== channel.toLowerCase()) return null;
  if (!((typeof id === "number" && Number.isSafeInteger(id)) || (typeof id === "string" && id.length > 0))) return null;
  return { id: String(id), title: title.trim(), username };
}

export function checkoutChannel(draft: unknown): { channel: string; verified: VerifiedTelegramChannel } | null {
  if (!draft || typeof draft !== "object") return null;
  const checkout = draft as Record<string, unknown>;
  const channel = normalizeChannel(String(checkout["channel"] ?? ""));
  const verified = checkout["verifiedChannel"];
  if (!channel || !verified || typeof verified !== "object") return null;
  const proof = verifyTelegramChannel({ ...(verified as Record<string, unknown>), type: "channel" }, channel);
  return proof ? { channel: `@${proof.username}`, verified: proof } : null;
}
