ALTER TABLE public.bot_users
  ADD COLUMN channel_bot_balance numeric NOT NULL DEFAULT 0;

ALTER TABLE public.topups
  ADD COLUMN balance_type text NOT NULL DEFAULT 'main';

CREATE TABLE public.channel_bot_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_user_id uuid NOT NULL REFERENCES public.bot_users(id),
  channel text NOT NULL,
  quantity integer NOT NULL CHECK (quantity >= 600),
  price numeric NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  admin_note text,
  completed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.channel_bot_orders TO authenticated;
GRANT ALL ON public.channel_bot_orders TO service_role;

ALTER TABLE public.channel_bot_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage channel bot orders"
ON public.channel_bot_orders
FOR ALL
TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::app_role)))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::app_role)));

CREATE INDEX channel_bot_orders_user_created_idx
ON public.channel_bot_orders (bot_user_id, created_at DESC);

CREATE INDEX channel_bot_orders_status_created_idx
ON public.channel_bot_orders (status, created_at DESC);

INSERT INTO public.settings (key, value)
VALUES ('channel_bot_min_deposit', '30')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.purchase_channel_bots(
  _bot_user_id uuid,
  _channel text,
  _quantity integer
)
RETURNS TABLE(order_id uuid, price_paid numeric, remaining_balance numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_price numeric;
  v_order_id uuid;
  v_balance numeric;
BEGIN
  IF _quantity IS NULL OR _quantity < 600 THEN
    RAISE EXCEPTION 'Minimum order is 600 bots';
  END IF;
  IF _channel IS NULL OR length(trim(_channel)) < 2 THEN
    RAISE EXCEPTION 'Channel is required';
  END IF;

  v_price := round(_quantity * 0.05, 2);

  UPDATE public.bot_users
  SET channel_bot_balance = round(channel_bot_balance - v_price, 2)
  WHERE id = _bot_user_id AND channel_bot_balance >= v_price
  RETURNING channel_bot_balance INTO v_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient Channel Bots balance';
  END IF;

  INSERT INTO public.channel_bot_orders (bot_user_id, channel, quantity, price)
  VALUES (_bot_user_id, trim(_channel), _quantity, v_price)
  RETURNING id INTO v_order_id;

  RETURN QUERY SELECT v_order_id, v_price, v_balance;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_channel_bot_order(_order_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_price numeric;
  v_balance numeric;
BEGIN
  UPDATE public.channel_bot_orders
  SET status = 'refunded', admin_note = 'Refunded to Channel Bots balance'
  WHERE id = _order_id AND status = 'pending'
  RETURNING bot_user_id, price INTO v_user_id, v_price;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only pending Channel Bots orders can be refunded';
  END IF;

  UPDATE public.bot_users
  SET channel_bot_balance = round(channel_bot_balance + v_price, 2)
  WHERE id = v_user_id
  RETURNING channel_bot_balance INTO v_balance;

  RETURN v_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purchase_channel_bots(uuid, text, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_channel_bots(uuid, text, integer) TO service_role;
REVOKE EXECUTE ON FUNCTION public.refund_channel_bot_order(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_channel_bot_order(uuid) TO service_role;