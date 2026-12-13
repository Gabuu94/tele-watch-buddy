import { describe, expect, it } from "vitest";
import { CHANNEL_BOT_PACKAGES, channelBotFunding, channelBotPrice, normalizeChannel } from "./channel-bots";

describe("Channel Bots pricing", () => {
  it("offers packages with varying totals at the existing rate", () => {
    expect(CHANNEL_BOT_PACKAGES.map(channelBotPrice)).toEqual([30, 50, 100, 250, 500]);
  });
  it("funds only the shortfall subject to the separate top-up minimum", () => {
    expect(channelBotFunding(50, 0)).toBe(50);
    expect(channelBotFunding(50, 40)).toBe(30);
    expect(channelBotFunding(50, 50)).toBe(0);
  });
  it("charges exactly $30 for the 600-bot minimum", () => {
    expect(channelBotPrice(600)).toBe(30);
  });

  it("charges $0.05 for each additional bot", () => {
    expect(channelBotPrice(601)).toBe(30.05);
    expect(channelBotPrice(1000)).toBe(50);
  });

  it("rejects quantities below 600", () => {
    expect(() => channelBotPrice(599)).toThrow("Minimum order is 600 bots");
  });

  it("rejects fractional bot quantities", () => {
    expect(() => channelBotPrice(600.5)).toThrow("Minimum order is 600 bots");
  });
});

describe("channel input", () => {
  it("accepts a public Telegram username or link", () => {
    expect(normalizeChannel("@My_Channel")).toBe("@My_Channel");
    expect(normalizeChannel("https://t.me/My_Channel")).toBe("@My_Channel");
  });
});
