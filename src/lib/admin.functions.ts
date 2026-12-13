import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(context: any) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden");
}

export const getMyAdminStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin
      .from("user_roles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");
    return { isAdmin: Boolean(data), adminCount: count ?? 0 };
  });

export const claimFirstAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin
      .from("user_roles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");
    if ((count ?? 0) > 0) throw new Error("An admin already exists");
    const { error } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: context.userId, role: "admin" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [users, proxies, available, orders, topups] = await Promise.all([
      supabaseAdmin.from("bot_users").select("*").order("created_at", { ascending: false }).limit(50),
      supabaseAdmin.from("proxies").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("proxies").select("id", { count: "exact", head: true }).eq("sold", false),
      supabaseAdmin
        .from("orders")
        .select("id, kind, price, details, created_at, bot_users(telegram_id, username)")
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("topups")
        .select("id, network, amount_usd, status, tx_hash, pay_address, balance_type, created_at, bot_users(telegram_id, username)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const revenue = (orders.data ?? []).reduce((sum: number, o: any) => sum + Number(o.price), 0);

    return {
      users: (users.data ?? []) as any[],
      orders: (orders.data ?? []) as any[],
      topups: (topups.data ?? []) as any[],
      stats: {
        userCount: (users.data ?? []).length,
        proxyCount: proxies.count ?? 0,
        availableCount: available.count ?? 0,
        revenue,
      },
    };
  });

export const adjustBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { botUserId: string; amount: number }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: user, error } = await supabaseAdmin
      .from("bot_users")
      .select("balance, telegram_id")
      .eq("id", data.botUserId)
      .single();
    if (error) throw new Error(error.message);
    const next = Number((user as any).balance) + Number(data.amount);
    const { error: updateError } = await supabaseAdmin
      .from("bot_users")
      .update({ balance: next })
      .eq("id", data.botUserId);
    if (updateError) throw new Error(updateError.message);
    try {
      const { sendMessage } = await import("@/lib/telegram.server");
      const delta = Number(data.amount);
      const sign = delta >= 0 ? "+" : "−";
      await sendMessage(
        Number((user as any).telegram_id),
        `💎 <b>BALANCE UPDATE</b>\n\nAn admin adjusted your balance by <b>${sign}$${Math.abs(delta).toFixed(2)}</b>.\n\nNew balance: <b>$${next.toFixed(2)}</b>`,
        [[{ text: "✦ Open shop", callback_data: "menu" }]],
      );
    } catch (e) {
      console.error("Balance notification failed:", e);
    }
    return { balance: next };
  });

export const listProxies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { search?: string } | undefined) => input ?? {})
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin.from("proxies").select("*").order("created_at", { ascending: false }).limit(200);
    if (data.search) {
      const s = `%${data.search}%`;
      query = query.or(`ip.ilike.${s},city.ilike.${s},country.ilike.${s},category.ilike.${s},isp.ilike.${s}`);
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows as any[];
  });

export type ProxyInput = {
  id?: string;
  category: string;
  continent: string;
  country: string;
  region: string;
  city: string;
  isp: string;
  ip: string;
  port: number;
  login: string;
  password: string;
  ping: number;
  zip: string;
  reveal_price: number;
  price: number;
  sold: boolean;
};

export const saveProxy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: ProxyInput) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...fields } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("proxies").update(fields).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: row, error } = await supabaseAdmin.from("proxies").insert(fields).select("id").single();
    if (error) throw new Error(error.message);
    return { id: (row as any).id as string };
  });

export const deleteProxy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("proxies").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const bulkAddProxies = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { category: string; text: string; price: number; revealPrice: number }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rows: any[] = [];
    const errors: string[] = [];
    for (const raw of data.text.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      // ip:port:login:pass:continent:country:region:city:isp:zip:ping
      const p = line.split(":").map((v) => v.trim());
      if (p.length < 10) {
        errors.push(line);
        continue;
      }
      rows.push({
        category: data.category,
        ip: p[0],
        port: Number(p[1]) || 8080,
        login: p[2],
        password: p[3],
        continent: p[4],
        country: p[5],
        region: p[6],
        city: p[7],
        isp: p[8],
        zip: p[9],
        ping: Number(p[10]) || 50,
        price: data.price,
        reveal_price: data.revealPrice,
      });
    }
    if (rows.length) {
      const { error } = await supabaseAdmin.from("proxies").insert(rows);
      if (error) throw new Error(error.message);
    }
    return { added: rows.length, skipped: errors.length };
  });

export const listWallets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("wallets").select("*").order("network");
    if (error) throw new Error(error.message);
    return data as any[];
  });

export const saveWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      id?: string;
      network: string;
      currency: string;
      address: string;
      memo?: string;
      active: boolean;
    }) => input,
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...fields } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("wallets").update(fields).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: row, error } = await supabaseAdmin.from("wallets").insert(fields).select("id").single();
    if (error) throw new Error(error.message);
    return { id: (row as any).id as string };
  });

export const deleteWallet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("wallets").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("settings").select("*");
    const map: Record<string, string> = {};
    for (const row of (data ?? []) as any[]) map[row.key] = row.value;
    return map;
  });

export const saveSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string; value: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("settings")
      .upsert({ key: data.key, value: data.value }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const approveTopup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; approve: boolean; amount?: number }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!data.approve) {
      const { error } = await supabaseAdmin.from("topups").update({ status: "rejected" }).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true };
    }
    const { creditTopupById } = await import("@/lib/bot.server");
    const amount = Number(data.amount);
    await creditTopupById(data.id, Number.isFinite(amount) && amount > 0 ? amount : undefined);
    return { ok: true };
  });

export const searchCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { search?: string } | undefined) => input ?? {})
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = supabaseAdmin
      .from("bot_users")
      .select("id, telegram_id, username, first_name, balance, channel_bot_balance, referral_earned, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (data.search) {
      const s = `%${data.search}%`;
      const asNumber = Number(data.search.replace(/[^0-9]/g, ""));
      const filters = [`username.ilike.${s}`, `first_name.ilike.${s}`];
      if (Number.isFinite(asNumber) && asNumber > 0) filters.push(`telegram_id.eq.${asNumber}`);
      query = query.or(filters.join(","));
    }
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows as any[];
  });

export const getCustomerAccount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { botUserId: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [user, orders, topups, referrals] = await Promise.all([
      supabaseAdmin.from("bot_users").select("*").eq("id", data.botUserId).maybeSingle(),
      supabaseAdmin
        .from("orders")
        .select("id, kind, price, details, created_at")
        .eq("bot_user_id", data.botUserId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("topups")
        .select("id, network, amount_usd, status, tx_hash, created_at")
        .eq("bot_user_id", data.botUserId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("bot_users")
        .select("id, telegram_id, username, created_at")
        .eq("referred_by", data.botUserId)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    return {
      user: user.data as any,
      orders: (orders.data ?? []) as any[],
      topups: (topups.data ?? []) as any[],
      referrals: (referrals.data ?? []) as any[],
    };
  });

export const saveWalletAddresses = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { entries: { network: string; currency: string; address: string; memo?: string }[] }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin.from("wallets").select("id, network, currency");
    let saved = 0;
    for (const e of data.entries) {
      const address = (e.address ?? "").trim();
      const match = ((existing ?? []) as any[]).find(
        (w) => w.network === e.network && w.currency === e.currency,
      );
      if (!address) {
        if (match) await supabaseAdmin.from("wallets").delete().eq("id", match.id);
        continue;
      }
      const fields = { network: e.network, currency: e.currency, address, memo: e.memo ?? null, active: true };
      if (match) await supabaseAdmin.from("wallets").update(fields).eq("id", match.id);
      else await supabaseAdmin.from("wallets").insert(fields);
      saved += 1;
    }
    return { saved };
  });

export const listNumberOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("number_orders")
      .select("id, service, country, tier, price, phone, status, code, expires_at, created_at, bot_users(username, telegram_id)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []) as any[];
  });

export const resolveNumberOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; action: "code" | "refund"; code?: string; phone?: string }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendMessage } = await import("@/lib/telegram.server");
    const { data: o, error } = await supabaseAdmin
      .from("number_orders")
      .select("*, bot_users(id, balance, telegram_id)")
      .eq("id", data.id)
      .single();
    if (error) throw new Error(error.message);
    const order = o as any;
    const chat = Number(order.bot_users.telegram_id);
    if (data.action === "refund") {
      if (order.status !== "waiting") throw new Error("Already closed");
      await supabaseAdmin.from("number_orders").update({ status: "refunded" }).eq("id", data.id);
      const nb = Number(order.bot_users.balance) + Number(order.price);
      await supabaseAdmin.from("bot_users").update({ balance: nb }).eq("id", order.bot_users.id);
      await sendMessage(chat, `✕ <b>NUMBER REFUNDED</b>\n\n${order.phone} · ${order.service}\n$${Number(order.price).toFixed(2)} returned.\nBalance <b>$${nb.toFixed(2)}</b>`, [[{ text: "☏ Get another number", callback_data: "num" }]]).catch(() => {});
      return { ok: true };
    }
    const code = String(data.code ?? "").trim();
    if (!code) throw new Error("Enter the code");
    const phone = String(data.phone ?? "").trim() || order.phone;
    await supabaseAdmin.from("number_orders").update({ status: "received", code, phone }).eq("id", data.id);
    await sendMessage(chat, `✦ <b>SMS RECEIVED</b>\n\n${order.service} · <code>${phone}</code>\n\nYour code  <b><code>${code.replace(/</g, "")}</code></b>`, [[{ text: "◷ My numbers", callback_data: "nmy" }]]).catch(() => {});
    return { ok: true };
  });

export const listChannelBotOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("channel_bot_orders")
      .select("id, channel, quantity, price, status, created_at, bot_users(username, telegram_id)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return (data ?? []) as any[];
  });

export const resolveChannelBotOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; action: "complete" | "refund" }) => input)
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("channel_bot_orders")
      .select("*, bot_users(telegram_id, username)")
      .eq("id", data.id)
      .single();
    if (error) throw new Error(error.message);
    const order = row as any;
    const chat = Number(order.bot_users.telegram_id);
    const channel = String(order.channel).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const { sendMessage } = await import("@/lib/telegram.server");

    if (data.action === "complete") {
      const { data: updated, error: updateError } = await supabaseAdmin
        .from("channel_bot_orders")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (updateError) throw new Error(updateError.message);
      if (!updated) throw new Error("Only pending Channel Bots orders can be completed");
      await sendMessage(
        chat,
        `✅ <b>CHANNEL BOTS ORDER COMPLETED</b>\n\nChannel  <b>${channel}</b>\nBots delivered  <b>${Number(order.quantity).toLocaleString()}</b>\nOrder total  <b>$${Number(order.price).toFixed(2)}</b>`,
        [[{ text: "◷ My bot orders", callback_data: "cbmy" }]],
      ).catch(() => {});
      return { ok: true };
    }

    const { data: newBalance, error: refundError } = await supabaseAdmin.rpc("refund_channel_bot_order", {
      _order_id: data.id,
    });
    if (refundError) throw new Error(refundError.message);
    await sendMessage(
      chat,
      `↩ <b>CHANNEL BOTS ORDER REFUNDED</b>\n\nChannel  <b>${channel}</b>\nReturned  <b>$${Number(order.price).toFixed(2)}</b>\nChannel Bots balance  <b>$${Number(newBalance).toFixed(2)}</b>`,
      [[{ text: "🤖 Channel Bots", callback_data: "cb" }]],
    ).catch(() => {});
    return { ok: true };
  });
