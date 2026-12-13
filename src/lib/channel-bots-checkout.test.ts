import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  user: { id: "test-user", telegram_id: 123, balance: 90, channel_bot_balance: 0, rules_accepted: true, approved: true, state: {} as Record<string, any> },
  send: vi.fn(),
  rpc: vi.fn(),
  getChat: vi.fn(),
}));

vi.mock("./telegram.server", () => ({ sendMessage: fixture.send, answerCallback: vi.fn(), sendPhoto: vi.fn(), qrUrl: vi.fn(), tg: fixture.getChat }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: fixture.rpc,
    from: (table: string) => {
      let update: Record<string, any> | undefined;
      let key = "";
      const result = () => {
        if (update) Object.assign(fixture.user, update);
        return { data: table === "bot_users" ? structuredClone(fixture.user) : table === "wallets" ? [{ id: "wallet", network: "TRC-20", currency: "usdt" }] : { value: key === "channel_bot_min_deposit" ? "30" : "" }, error: null };
      };
      const query: any = {
        select: () => query,
        update: (value: Record<string, any>) => { update = value; return query; },
        eq: (column: string, value: string) => { if (column === "key") key = value; return query; },
        order: async () => result(),
        maybeSingle: async () => result(),
        single: async () => result(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
      };
      return query;
    },
  }),
}));

import { handleUpdate } from "./bot.server";

const click = (data: string) => handleUpdate({ callback_query: { id: "test", data, from: { id: 123 }, message: { chat: { id: 123 } } } });
const message = (text: string) => handleUpdate({ message: { text, from: { id: 123 }, chat: { id: 123 } } });

describe("Channel Bots checkout", () => {
  beforeEach(() => {
    fixture.user.state = { vip: true };
    fixture.user.channel_bot_balance = 0;
    fixture.send.mockReset();
    fixture.rpc.mockReset();
    fixture.getChat.mockReset();
    fixture.getChat.mockResolvedValue({ ok: true, result: { id: -1001234567890, title: "My Channel", type: "channel", username: "My_Channel" } });
    fixture.rpc.mockResolvedValue({ data: { order_id: "test-order", price_paid: 50, remaining_balance: 10 }, error: null });
  });

  it("lets a buyer with zero balance enter a channel, review it, and select a priced package without a charge", async () => {
    await click("cbbuy");
    expect(fixture.user.state['awaiting']).toBe("cbchannel");
    await message("https://t.me/My_Channel");
    expect(fixture.user.state['cbCheckout']).toMatchObject({ channel: "@My_Channel" });
    expect(fixture.getChat).toHaveBeenCalledWith("getChat", { chat_id: "@My_Channel" });
    await click("cbpackages");
    await click("cbqty:1000");
    expect(fixture.user.state['cbCheckout']).toMatchObject({ channel: "@My_Channel", quantity: 1000, reviewed: false });
    await click("cbconfirm");
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(fixture.user.balance).toBe(90);
  });

  it("retains the checked destination and quantity when funding from the payment step", async () => {
    await click("cbbuy");
    await message("@My_Channel");
    await click("cbpackages");
    await click("cbqty:1000");
    await click("cbpay");
    await click("cbfundorder");
    expect(fixture.user.state['amount']).toBe(50);
    expect(fixture.user.state['topupType']).toBe("channel_bots");
    expect(fixture.user.state['cbCheckout']).toMatchObject({ channel: "@My_Channel", quantity: 1000, reviewed: true });
    expect(fixture.user.state['vip']).toBe(true);
    expect(fixture.rpc).not.toHaveBeenCalled();
    fixture.user.channel_bot_balance = 60;
    await click("cbpay");
    await click("cbconfirm");
    expect(fixture.rpc).toHaveBeenCalledWith("purchase_channel_bots", { _bot_user_id: "test-user", _channel: "@My_Channel", _quantity: 1000 });
    expect(fixture.user.state['cbCheckout']).toBeNull();
    expect(fixture.user.balance).toBe(90);
  });

  it("accepts custom quantities and rejects invalid destinations", async () => {
    await click("cbbuy");
    await message("https://example.com/channel");
    expect(fixture.user.state['awaiting']).toBe("cbchannel");
    await message("@My_Channel");
    await click("cbpackages");
    await message("1250");
    expect(fixture.user.state['cbCheckout']['quantity']).toBe(1250);
    await click("cb");
    expect(fixture.user.state['cbCheckout']).toBeNull();
  });

  it("keeps the link step open when Telegram says the destination is a group or unavailable", async () => {
    await click("cbbuy");
    fixture.getChat.mockResolvedValueOnce({ ok: true, result: { id: 123, title: "My Group", type: "supergroup", username: "My_Channel" } });
    await message("@My_Channel");
    expect(fixture.user.state['awaiting']).toBe("cbchannel");
    expect(fixture.user.state['cbCheckout']).toBeNull();
    fixture.getChat.mockResolvedValueOnce({ ok: false, description: "chat not found" });
    await message("@My_Channel");
    expect(fixture.user.state['awaiting']).toBe("cbchannel");
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it("does not allow payment for an old draft without Telegram verification", async () => {
    fixture.user.channel_bot_balance = 100;
    fixture.user.state['cbCheckout'] = { channel: "@My_Channel", quantity: 1000, reviewed: true };
    await click("cbconfirm");
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(fixture.user.channel_bot_balance).toBe(100);
  });
});