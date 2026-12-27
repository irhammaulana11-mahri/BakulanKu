import { Button } from '@/components/ui/button';
import { type BuyerOrder } from '@/lib/buyer/order-status';
import { ConfirmPhone } from './confirm-phone';
import { OrderReviewCard } from './order-review-card';
import { AddOnsCard, DeliveryCard, PaymentSummaryCard, PickupCodeCard, QrisCard, ShopAgainCard } from './order-status-cards';
import { PrepayPanel } from './prepay-panel';

export function OrderStatusAside({ order, orderToken, isDelivery, pendingSubstitutions, shownTotal, cancellable, onRequestCancel, onOrderChange, onRefresh }: {
  order: BuyerOrder;
  orderToken: string | undefined;
  isDelivery: boolean;
  pendingSubstitutions: number;
  shownTotal: number;
  cancellable: boolean;
  onRequestCancel: () => void;
  onOrderChange: (order: BuyerOrder) => void;
  onRefresh: () => void;
}) {
  return (
    <aside className="space-y-5 lg:col-span-5">
      {order.status === 'siap_diambil' && order.pickupCode && (
        <PickupCodeCard code={order.pickupCode} isDelivery={isDelivery} />
      )}

      {(order.parent || order.addOns.length > 0 || order.canAddOn) && (
        <AddOnsCard order={order} orderToken={orderToken} />
      )}
      {!order.phoneConfirmed && order.status === 'baru' && (
        <ConfirmPhone orderId={order.id} orderToken={orderToken} onDone={onOrderChange} />
      )}
      {order.status === 'menunggu_bayar' && order.paymentMethod === 'qris' && (
        <PrepayPanel order={order} orderToken={orderToken} onUploaded={onRefresh} />
      )}

      {isDelivery && (
        <DeliveryCard order={order} />
      )}

      <PaymentSummaryCard order={order} isDelivery={isDelivery} pendingSubstitutions={pendingSubstitutions} shownTotal={shownTotal} />

      {order.qris && <QrisCard order={order} isDelivery={isDelivery} shownTotal={shownTotal} />}

      {order.status === 'selesai' && (
        <OrderReviewCard order={order} orderToken={orderToken} onSaved={onOrderChange} />
      )}

      {(order.status === 'selesai' || order.status === 'dibatalkan') && (
        <ShopAgainCard order={order} />
      )}

      {cancellable && (
        <Button
          type="button"
          variant="ghost"
          className="w-full border border-border bg-card text-destructive hover:bg-surface"
          onClick={onRequestCancel}
        >
          Batalkan pesanan
        </Button>
      )}
    </aside>
  );
}
