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
