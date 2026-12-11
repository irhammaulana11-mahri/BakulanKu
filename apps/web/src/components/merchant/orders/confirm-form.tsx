'use client';

import { formatQuantity, formatRupiah } from '@bakulanku/shared';
import { Send } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AmountField, ChoiceChips } from '@/components/ui/form-controls';
import { Sheet } from '@/components/ui/sheet';
import type { Order, OrderLine } from '@/lib/orders/board';
import {
  askedLines, confirmBody, initialChoices, linePreview, totalPreview, type Choice, type ConfirmBody,
} from '@/lib/orders/confirm';
import { formatStockAmount, type Product } from '@/lib/products/list';
import { formatAmountInput } from '@/lib/quantity-input';
import { SubstituteSheet } from './substitute-sheet';

function ConfirmLine({ line, choice, products, onChange, onReplace }: {
  line: OrderLine;
  choice: Choice;
  products: Product[];
  onChange: (choice: Choice) => void;
  onReplace: () => void;
}) {
  const headingId = useId();
  const preview = linePreview(line, choice, products);
  const substitute = choice.status === 'diganti' ? products.find((p) => p.id === choice.productId) : null;
  /** Stock is counted in the product's base unit. */
  const baseUnit = products.find((p) => p.id === line.productId)?.unit ?? line.unit;
  const asked = formatQuantity(line.requestedQuantity, line.unit);
  const options: { value: Choice['status']; label: string }[] = [
    { value: 'tersedia', label: 'Ada' },
    { value: 'habis', label: 'Habis' },
  ];
  if (line.allowSubstitute) options.push({ value: 'diganti', label: 'Ganti' });

  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2 id={headingId} className="min-w-0 text-base font-bold break-words">{line.productName}</h2>
          <span className="shrink-0 font-extrabold">{preview.total === null ? '–' : formatRupiah(preview.total)}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          Diminta {asked}{choice.status !== 'habis' && <> · {formatRupiah(preview.price)} / {preview.unit}</>}
        </p>
        {substitute && <p className="text-sm font-semibold text-primary-strong">Diganti: {substitute.name} ({preview.unit})</p>}
        {line.acceptBlocker === 'stok_kurang' && (
          <p className="text-sm font-semibold text-primary-strong">
            Stok tidak cukup{line.availableStock !== null && `, sisa ${formatStockAmount(line.availableStock, baseUnit)}`}
          </p>
        )}
      </div>
      {substitute && <Button variant="outline" onClick={onReplace}>Ubah pengganti</Button>}
      <ChoiceChips
        legend="Barang"
        name={`status-${line.id}`}
        options={options}
        value={choice.status}
        onChange={(status) => {
          if (status === 'diganti') onReplace();
          else if (status === 'habis') onChange({ status });
          else onChange({ status, quantity: formatAmountInput(line.requestedQuantity) });
        }}
      />
      {choice.status !== 'habis' && (
        <AmountField
          label={preview.weighed ? 'Hasil timbang' : 'Jumlah'}
          unit={preview.unit}
          fractions={preview.weighed}
          step={preview.weighed ? '0.05' : '1'}
          value={choice.quantity}
          error={preview.error}
          onChange={(quantity) => onChange({ ...choice, quantity })}
        />
      )}
    </article>
  );
}

export function ConfirmForm({ order, products, sending, onSend }: {
  order: Order;
  products: Product[];
  sending: boolean;
  onSend: (body: ConfirmBody) => void;
}) {
  const lines = askedLines(order);
  const [choices, setChoices] = useState(() => initialChoices(order));
  const [replacing, setReplacing] = useState<OrderLine | null>(null);
  const [warning, setWarning] = useState(false);
  const total = totalPreview(lines, choices, products);
  const body = confirmBody(lines, choices, products);
  const nothingLeft = lines.every((line) => choices[line.id]!.status === 'habis');
  const offers = lines.some((line) => choices[line.id]!.status === 'diganti');
  const set = (lineId: string, choice: Choice) => setChoices((now) => ({ ...now, [lineId]: choice }));

  let label = `Kirim total ke ${order.buyerName}`;
  if (offers) label = `Kirim tawaran ke ${order.buyerName}`;
  if (nothingLeft) label = 'Semua habis';

  return (
    <div className="flex flex-col gap-3">
      {lines.map((line) => (
        <ConfirmLine key={line.id} line={line} choice={choices[line.id]!} products={products}
          onChange={(choice) => set(line.id, choice)} onReplace={() => setReplacing(line)} />
      ))}
      <div className="sticky bottom-16 -mx-4 flex flex-col gap-2 border-t bg-card px-4 py-3 lg:bottom-0">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-muted-foreground">
            Total final <span className="text-xs">(perkiraan {formatRupiah(order.estimatedTotal)})</span>
          </span>
          <span data-testid="total-final" className="text-2xl font-extrabold">{total === null ? '–' : formatRupiah(total)}</span>
        </div>
        <Button size="lg" loading={sending} disabled={!body}
          onClick={() => body && (nothingLeft ? setWarning(true) : onSend(body))}>
          {!nothingLeft && !sending && <Send aria-hidden />}
          {label}
        </Button>
      </div>
      <SubstituteSheet
        line={replacing}
        products={products}
        onClose={() => setReplacing(null)}
        onPick={(option) => {
          set(replacing!.id, { status: 'diganti', productId: option.productId, unitId: option.unitId, quantity: '1' });
          setReplacing(null);
        }}
      />
      <Sheet
        open={warning}
        onOpenChange={setWarning}
        title="Semua barang habis?"
        description={`Pesanan akan dibatalkan dan ${order.buyerName} diberi tahu lewat WhatsApp.`}
        footer={(
          <Button variant="destructive" onClick={() => {
            setWarning(false);
            if (body) onSend(body);
          }}>Ya, batalkan pesanan</Button>
        )}
      >
        <p>Kalau masih ada barang yang bisa dijual, tutup lalu tandai Ada.</p>
      </Sheet>
    </div>
  );
}
