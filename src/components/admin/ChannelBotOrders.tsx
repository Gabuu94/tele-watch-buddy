import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listChannelBotOrders, resolveChannelBotOrder } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function ChannelBotOrderRow({ order }: { order: any }) {
  const queryClient = useQueryClient();
  const resolveFn = useServerFn(resolveChannelBotOrder);
  const mutation = useMutation({
    mutationFn: (action: "complete" | "refund") => resolveFn({ data: { id: order.id, action } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["channel-bot-orders"] }),
  });

  return (
    <Card>
      <CardContent className="space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{order.channel}</span>
          <span className="text-muted-foreground">· {Number(order.quantity).toLocaleString()} bots</span>
          <Badge variant={order.status === "pending" ? "default" : "secondary"}>{order.status}</Badge>
          <span className="ml-auto font-medium">${Number(order.price).toFixed(2)}</span>
        </div>
        <div className="text-xs text-muted-foreground">
          {order.bot_users?.username ? `@${order.bot_users.username}` : `ID ${order.bot_users?.telegram_id ?? "?"}`}
          {" · "}{new Date(order.created_at).toLocaleString()}
        </div>
        {order.status === "pending" ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate("complete")}>
              Mark delivered
            </Button>
            <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate("refund")}>
              Refund to bot balance
            </Button>
          </div>
        ) : null}
        {mutation.error ? <p className="text-xs text-destructive">{mutation.error.message}</p> : null}
      </CardContent>
    </Card>
  );
}

export function ChannelBotOrders() {
  const listFn = useServerFn(listChannelBotOrders);
  const query = useQuery({
    queryKey: ["channel-bot-orders"],
    queryFn: () => listFn({}),
    refetchInterval: 15000,
  });

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Paid Channel Bots orders wait here for manual delivery. Refunds return to the customer's separate Channel Bots balance.
      </p>
      {(query.data ?? []).map((order) => <ChannelBotOrderRow key={order.id} order={order} />)}
      {!query.isLoading && !query.data?.length ? (
        <p className="text-sm text-muted-foreground">No Channel Bots orders yet.</p>
      ) : null}
    </div>
  );
}
