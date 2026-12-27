// The four source records, editable. Text stays text until the server checks it.
const MONEY = ['orderPricePaise', 'invoicePricePaise'];

export const toForm = (inputs) => Object.fromEntries(Object.entries(inputs).map(([key, v]) => [
  key, typeof v === 'boolean' ? v : String(MONEY.includes(key) ? v / 100 : v),
]));

export const toInputs = (form) => Object.fromEntries(Object.entries(form).map(([key, v]) => {
  if (typeof v === 'boolean') return [key, v];
  if (v.trim() === '' || Number.isNaN(Number(v))) return [key, null];
  return [key, MONEY.includes(key) ? Math.round(Number(v) * 100) : Number(v)];
}));

const PRESETS = {
  sample: ['Short and damaged', { deliveredUnits: '8', damagedUnits: '1' }],
  live: ['One more arrives', { deliveredUnits: '9', damagedUnits: '1' }],
  complete: ['Complete delivery', { deliveredUnits: '10', damagedUnits: '0' }],
  missing: ['No inspection record', { deliveredUnits: '8', damagedUnits: '1', inspectionMissing: true }],
  impossible: ['More arrived than ordered', { deliveredUnits: '12', damagedUnits: '0' }],
};
const BASE = { orderedUnits: '10', orderPricePaise: '800', billedUnits: '10', invoicePricePaise: '800', receiptMissing: false, inspectionMissing: false };

export function Records({ form, setForm, disabled }) {
  const set = (key, value) => setForm({ ...form, [key]: value });
  const preset = Object.keys(PRESETS).find((id) => Object.entries({ ...BASE, ...PRESETS[id][1] }).every(([k, v]) => form[k] === v)) ?? 'custom';
  const field = (key, label, unit) => (
    <label>
      <span>{label}</span>
      <span className="value">{unit === '₹' && '₹'}<input inputMode="decimal" value={form[key]} disabled={disabled} onChange={(e) => set(key, e.target.value)} />{unit !== '₹' && unit}</span>
    </label>
  );
  return (
    <section className="records" aria-labelledby="records-title">
      <div className="section-head">
        <h2 id="records-title">Source records</h2>
        <select aria-label="Example case" value={preset} disabled={disabled} onChange={(e) => setForm({ ...BASE, ...PRESETS[e.target.value][1] })}>
          {Object.entries(PRESETS).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
          {preset === 'custom' && <option value="custom">Your own counts</option>}
        </select>
      </div>
      <p className="item">USB-C hub, one item, prices in rupees</p>
      <Slip id="PO-104" title="Purchase order">{field('orderedUnits', 'Ordered', 'units')}{field('orderPricePaise', 'Unit price', '₹')}</Slip>
      <Slip id="INV-104" title="Invoice">{field('billedUnits', 'Billed', 'units')}{field('invoicePricePaise', 'Unit price', '₹')}</Slip>
      <Slip id="GR-104" title="Goods receipt" missing={form.receiptMissing} onMissing={(v) => set('receiptMissing', v)} disabled={disabled}>{field('deliveredUnits', 'Delivered', 'units')}</Slip>
      <Slip id="QC-104" title="Inspection" missing={form.inspectionMissing} onMissing={(v) => set('inspectionMissing', v)} disabled={disabled}>{field('damagedUnits', 'Damaged', 'units')}</Slip>
    </section>
  );
}

function Slip({ id, title, children, missing, onMissing, disabled }) {
  return (
    <fieldset className={missing ? 'slip missing' : 'slip'}>
      <legend>{title} <span>{id}</span></legend>
      {missing ? <p>No record on file.</p> : children}
      {onMissing && <label className="check"><input type="checkbox" checked={missing} disabled={disabled} onChange={(e) => onMissing(e.target.checked)} /> Leave this record out</label>}
    </fieldset>
  );
}
