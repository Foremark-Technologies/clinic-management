import { type Ctx, type Row, choice, id, money, need, owner, str, found, Problem } from './core';
const modes = ['Cash', 'UPI', 'Card'];
export class BillingService {
  constructor(private c: Ctx) {}
  async create(kind: 'invoices' | 'estimates') {
    const b = this.c.var.body;
    need(Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 40, 'Select 1–40 services.');
    const seen = new Set<number>();
    const items = b.items.map((item: Row) => {
      need(item && typeof item === 'object');
      const service_id = id(item.service_id);
      need(!seen.has(service_id), 'Combine quantities for duplicate services.');
      seen.add(service_id);
      need(
        Object.keys(item).every((k) => ['service_id', 'qty', 'rate_inr', 'unit_price'].includes(k)),
        'Unexpected item field.',
      );
      need(!(item.rate_inr != null && item.unit_price != null), 'Send only one price per service.');
      const rate = item.rate_inr ?? item.unit_price;
      return { service_id, qty: id(item.qty ?? 1, 1, 100), expected: rate == null ? null : money(rate) };
    });
    const bill = kind === 'invoices';
    const misc = bill ? money(b.misc_amount ?? 0) : 0;
    const note = str(b.misc_note, 250, false);
    need(!misc || note, 'Describe the consumables charge.');
    const discount = bill ? money(b.discount_inr ?? 0) : 0;
    const paid = bill && choice(b.status ?? 'Due', ['Paid', 'Due']) === 'Paid';
    const mode = paid ? choice(b.payment_mode, modes) : null;
    try {
      const [row] = await this.c.env.db.query(
        'SELECT issue_document($1,$2,$3::jsonb,$4,$5,$6,$7) AS doc',
        [kind, id(b.patient_id), JSON.stringify(items), misc, note, discount, mode],
      );
      return row.doc;
    } catch (e) {
      const msg = (e as Error).message;
      if (/Inactive service|Rate mismatch/.test(msg))
        throw new Problem(
          'The published rate or availability changed. Refresh and review the items.',
          409,
        );
      if (/Excess discount/.test(msg)) throw new Problem('Discount exceeds the charges.');
      throw e;
    }
  }
  async update() {
    const b = this.c.var.body;
    if (b.status === 'Void') {
      owner(this.c);
      return found(
        (
          await this.c.env.db.query(
            `UPDATE invoices SET status='Void',void_reason=$2,voided_by=$3,voided_at=now()
    WHERE id=$1 AND status<>'Void' RETURNING *`,
            [id(b.id), str(b.void_reason, 500), this.c.var.user.id],
          )
        )[0],
      );
    }
    need(b.status === 'Paid', 'Only outstanding bills can be paid.');
    return found(
      (
        await this.c.env.db.query(
          `UPDATE invoices SET status='Paid',payment_mode=$2,paid_at=now()
   WHERE id=$1 AND status='Due' RETURNING *`,
          [id(b.id), choice(b.payment_mode, modes)],
        )
      )[0],
    );
  }
}
