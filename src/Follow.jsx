import { useState } from 'react';
import { api, countdown, hhmm, useNow, usePoll } from './lib.js';
import { Arrow } from './icons.jsx';
import { Sheet } from './Home.jsx';

// Mitverfolgen: die Fahrt eines Kontakts, nur lesen. Öffnet sich aus dessen Benachrichtigung.
export default function Follow({ owner, onClose }) {
  const now = useNow();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  usePoll(() => {
    api('/follow', { owner }).then((x) => { setD(x); setErr(''); }).catch((e) => setErr(e.message));
  }, [owner], { at: [15, 45] });

  const name = d?.name || owner.split('@')[0];
  const tr = d?.trip;
  const arrived = tr && (tr.arrived || (tr.arrival && now >= tr.arrival));
  const title = !tr ? `Fahrt von ${name}` : arrived ? `${name} ist angekommen` : tr.departed ? `${name} ist unterwegs` : `${name} fährt gleich los`;
  const late = (a, b) => a && b && hhmm(a) !== hhmm(b);

  let status = null;
  if (tr) {
    if (arrived) status = <>Angekommen{tr.dest && <> in <b>{tr.dest}</b></>}{tr.arrival && <> um <b>{hhmm(tr.arrival)}</b></>}</>;
    else if (!tr.departed) { const c = countdown(tr.dep, now, false); status = <>Fährt {c.past ? 'jetzt' : <>in <b>{c.text} {c.unit}</b></>} ab {tr.stopName}</>; }
    else if (tr.arrival) { const c = countdown(tr.arrival, now, false); status = <>Ankunft{tr.dest && <> in {tr.dest}</>} {c.past ? 'jetzt' : <>in <b>{c.text} {c.unit}</b></>}</>; }
    else status = <>Unterwegs</>;
  }

  return (
    <Sheet title={title} onClose={onClose}>
      {!d && !err && <p className="hint">Lade …</p>}
      {err && !d && <p className="banner">Fahrt nicht abrufbar ({err}).</p>}
      {d && !tr && <p className="hint">{name} ist gerade nicht unterwegs (oder hat dich zu dieser Fahrt nicht eingeladen).</p>}
      {tr && (
        <>
          <div className="tripcard">
            <span className="line">{tr.line}</span>
            <span className="what">
              <span className="dir"><Arrow width="16" height="16" />{tr.direction}</span>
              <span className="sub">ab {tr.stopName} · {hhmm(tr.dep)}{hhmm(tr.dep) !== tr.plan && <s> {tr.plan}</s>}</span>
              {tr.dest && tr.arrival && <span className="sub">an {tr.dest} · {hhmm(tr.arrival)}{late(tr.arrival, tr.arrivalPlan) && <s> {hhmm(tr.arrivalPlan)}</s>}</span>}
            </span>
          </div>
          <p className="follow-status">{status}{tr.ret && !arrived && ' · auf dem Rückweg'}</p>
          {tr.legs?.length > 1 && !arrived && (
            <ul className="follow-legs">
              {tr.legs.map((l, i) => (
                <li key={i}><span className="line sm">{l.line}</span> {l.from} {hhmm(l.dep)} → {l.to} {hhmm(l.arr)}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="hint">Du musst nichts tun – das ist die Fahrt von {name}. Die Ansicht aktualisiert sich von selbst.</p>
      <button type="button" className="primary" onClick={onClose}>Schließen</button>
    </Sheet>
  );
}
