import { describe, expect, it } from "vitest";
import { CHANNEL_BOT_PACKAGES, channelBotFunding, channelBotPrice, checkoutChannel, normalizeChannel, verifyTelegramChannel } from "./channel-bots";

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

  it("verifies the Telegram response is the requested public channel", () => {
    expect(verifyTelegramChannel({ id: -1001234567890, title: "My Channel", type: "channel", username: "My_Channel" }, "https://t.me/My_Channel")).toEqual({
      id: "-1001234567890",
      title: "My Channel",
      username: "My_Channel",
    });
  });

  it("rejects groups, mismatched usernames, and unavailable channel responses", () => {
    expect(verifyTelegramChannel({ id: 123, title: "My Group", type: "supergroup", username: "My_Channel" }, "@My_Channel")).toBeNull();
    expect(verifyTelegramChannel({ id: -1001234567890, title: "Other", type: "channel", username: "Other_Channel" }, "@My_Channel")).toBeNull();
    expect(verifyTelegramChannel(undefined, "@My_Channel")).toBeNull();
  });

  it("requires verification to match the checkout destination", () => {
    const verifiedChannel = { id: "-1001234567890", title: "My Channel", username: "My_Channel" };
    expect(checkoutChannel({ channel: "@My_Channel", verifiedChannel })?.channel).toBe("@My_Channel");
    expect(checkoutChannel({ channel: "@Other_Channel", verifiedChannel })).toBeNull();
    expect(checkoutChannel({ channel: "@My_Channel" })).toBeNull();
  });
});
