export const CHANNEL_BOT_MIN_QUANTITY = 600;
export const CHANNEL_BOT_UNIT_PRICE = 0.05;
export const CHANNEL_BOT_MIN_DEPOSIT = 30;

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
