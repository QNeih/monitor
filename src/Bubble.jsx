import { useEffect, useRef, useState } from 'react';
import { api, hhmm, useAuth, usePoll, useStored } from './lib.js';
import { Sheet } from './Home.jsx';

// Blase für Fahrten von Kontakten, zu denen ich eingeladen bin: frei verschiebbar, rastet am linken oder rechten Rand ein,
// Position bleibt im Gerät. Antippen öffnet „Mitverfolgen“ (bei mehreren erst eine Auswahl).
export default function Bubble({ onOpen }) {
  const auth = useAuth();
  const [trips, setTrips] = useState([]);
  const [pos, setPos] = useStored('bubblePos', { side: 'right', y: 0.62 }); // y = Anteil der Fensterhöhe
  const [drag, setDrag] = useState(null); // {x, y} während des Ziehens
  const [pick, setPick] = useState(false);
  const start = useRef(null);

  usePoll(() => {
    if (!auth) { setTrips([]); return; }
    api('/following').then((d) => setTrips(d.trips || [])).catch(() => {});
  }, [!!auth], { at: [20, 50] });
  useEffect(() => { if (!trips.length) setPick(false); }, [trips.length]);

  if (!trips.length) return null;
  const SIZE = 52, M = 10;
  const clampY = (y) => Math.min(Math.max(y, 70), window.innerHeight - 150);
  const restY = clampY(pos.y * window.innerHeight);
  const style = drag
    ? { left: drag.x - SIZE / 2, top: drag.y - SIZE / 2, transition: 'none' }
    : { [pos.side]: M, top: restY };

  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY, moved: false }; };
  const move = (e) => {
    const s = start.current;
    if (!s) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return; // kleiner Wackler = Antippen
    s.moved = true;
    setDrag({ x: e.clientX, y: e.clientY });
  };
  const up = (e) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) { if (trips.length === 1) onOpen(trips[0].owner); else setPick(true); return; }
    setDrag(null);
    setPos({ side: e.clientX < window.innerWidth / 2 ? 'left' : 'right', y: clampY(e.clientY - SIZE / 2) / window.innerHeight });
  };

  const t = trips[0];
  const label = (x) => (x.arrived ? 'da' : x.departed && x.arrival ? `an ${hhmm(x.arrival)}` : x.departed ? 'unterwegs' : `ab ${hhmm(x.dep)}`);
  return (
    <>
      <div className="bubble" style={style} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null); }}
        role="button" tabIndex={0} aria-label={`Fahrt von ${t.name} mitverfolgen`} onKeyDown={(e) => e.key === 'Enter' && (trips.length === 1 ? onOpen(t.owner) : setPick(true))}>
        <span className="face">{t.name[0]?.toUpperCase()}</span>
        {trips.length > 1 && <span className="more">+{trips.length - 1}</span>}
        <span className="when">{label(t)}</span>
      </div>
      {pick && (
        <Sheet title="Mitverfolgen" onClose={() => setPick(false)}>
          <ul className="stoplist">
            {trips.map((x) => (
              <li key={x.owner}>
                <button type="button" className="grow" onClick={() => { setPick(false); onOpen(x.owner); }}>
                  <b>{x.name}</b> · {x.line}{x.dest ? ` nach ${x.dest}` : ''} · {label(x)}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}
