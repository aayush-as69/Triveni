// The four source records, editable, in a drawer beside the stage. Until a check has
// run, the open box on stage follows the counts. Text stays text until the server reads it.
import { toForm, toInputs } from './draft.js';
import { StopButton } from './buttons.jsx';

const EXAMPLES = [
  ['Short and damaged', {}],
  ['One more arrives', { deliveredUnits: 9 }],
  ['Complete delivery', { deliveredUnits: 10, damagedUnits: 0 }],
  ['No inspection record', { inspectionMissing: true }],
  ['More arrived than ordered', { deliveredUnits: 12, damagedUnits: 0 }],
];

const formsFor = (sample) => EXAMPLES.map(([label, change]) => [label, toForm({ ...sample, ...change })]);
const matching = (forms, form) => forms.findIndex(([, example]) => JSON.stringify(example) === JSON.stringify(form));

/** The name of the example on screen, or that the counts are the person's own. */
export const caseName = (form, sample) => formsFor(sample)[matching(formsFor(sample), form)]?.[0] ?? 'Your own counts';

export function RecordsDrawer({ drawer, busy, act, ...props }) {
  const close = () => drawer.current.close();
  return (
    <dialog ref={drawer} className="drawer" aria-labelledby="records-title" onClick={(e) => { if (e.target === drawer.current) close(); }}>
      <div>
        <div className="drawer-head">
          <h2 id="records-title">Source records</h2>
          <button type="button" onClick={close}>Close</button>
        </div>
        <Records {...props} disabled={busy} />
        <div className="drawer-foot">{busy ? <StopButton act={act} /> : <button type="submit" form="run-form" className="primary">Check this case</button>}</div>
      </div>
    </dialog>
  );
}

function Records({ form, sample, setForm, disabled }) {
  const examples = formsFor(sample);
  const current = matching(examples, form);
  const inputs = toInputs(form);
  const set = (key, value) => setForm({ ...form, [key]: value });
  const field = (key, label, unit) => {
    const unreadable = inputs[key] === null;
    return (
      <>
        <label>
          <span>{label}</span>
          <span className="value">
            {unit === '₹' && '₹'}
            <input inputMode="decimal" value={form[key]} disabled={disabled} aria-invalid={unreadable} aria-describedby={unreadable ? `${key}-hint` : undefined} onChange={(e) => set(key, e.target.value)} />
            {unit !== '₹' && unit}
          </span>
        </label>
        {unreadable && <p className="hint-error" id={`${key}-hint`}>{unit === '₹' ? 'Up to two decimals, like 800.50' : 'Whole numbers only, like 8'}</p>}
      </>
    );
  };
  return (
    <div className="records">
      <select aria-label="Example case" value={current} disabled={disabled} onChange={(e) => setForm(examples[e.target.value][1])}>
        {examples.map(([label], n) => <option key={label} value={n}>{label}</option>)}
        {current === -1 && <option value={-1}>Your own counts</option>}
      </select>
      <p className="hint">USB-C hub, one item, prices in rupees</p>
      <Slip id="PO-104" title="Purchase order">{field('orderedUnits', 'Ordered', 'units')}{field('orderPricePaise', 'Unit price', '₹')}</Slip>
      <Slip id="INV-104" title="Invoice">{field('billedUnits', 'Billed', 'units')}{field('invoicePricePaise', 'Unit price', '₹')}</Slip>
      <Slip id="GR-104" title="Goods receipt" missing={form.receiptMissing} onMissing={(v) => set('receiptMissing', v)} disabled={disabled}>{field('deliveredUnits', 'Delivered', 'units')}</Slip>
      <Slip id="QC-104" title="Inspection" missing={form.inspectionMissing} onMissing={(v) => set('inspectionMissing', v)} disabled={disabled}>{field('damagedUnits', 'Damaged', 'units')}</Slip>
    </div>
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
