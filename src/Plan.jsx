import { useEffect, useMemo, useState } from 'react';
import { api, countdown, hhmm, nextAt, nowS, ridesOf, routeArr, routeDep, shortName, tOf, tripFromLeg, useNow, useStored } from './lib.js';
import StopSearch from './StopSearch.jsx';
import { Undo } from './icons.jsx';

// Leerer Sprung: planen.
export default function Plan({ setTrip }) {
  return (
    <section className="page">
      <h1>Sprung planen</h1>
      <Planner setTrip={setTrip} />
      <p className="hint small">Nur schauen, wann die Bahn kommt? Das geht im Haus – eine Bahn antippen startet den Sprung auch von dort.</p>
    </section>
  );
}

const soon = (min) => hhmm(Math.ceil((nowS() + min * 60) / 300) * 300);

// Von (alle Haus-Haltestellen oder eine beliebige) → Ziel, Ankunft bis / Abfahrt ab.
// back: Rückweg zu fixedDest (Abfahrt ab jetzt, Von muss gewählt werden); der Sprung endet still nach der Ankunft.
export function Planner({ setTrip, fixedDest, back = false, invite = [], onCancel }) {
  const [stops, setStops] = useStored('stops', []);
  const [from, setFrom] = useState(back || !stops.length ? 'pick' : 'all'); // 'all' | 'pick' | {id, name}
  const [destSel, setDest] = useState(null);
  const dest = fixedDest || destSel;
  const [mode, setMode] = useState(back ? 'dep' : 'arr'); // 'arr' = Ankunft bis, 'dep' = Abfahrt ab
  const [time, setTime] = useState(() => (back ? hhmm(nowS()) : soon(30)));
  const [sort, setSort] = useStored('planSort', 'best'); // 'best' = späteste Abfahrt (arr) / früheste Ankunft (dep), 'few' = wenigste Umstiege
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const now = useNow();
  const target = /^\d\d:\d\d$/.test(time) ? nextAt(time, now) : null;
  const tomorrow = target && target - now > 20 * 3600;
  const origins = from === 'all' ? stops : typeof from === 'object' ? [from] : [];
  const okey = origins.map((s) => s.id).join(',');

  useEffect(() => {
    if (!dest || !okey || !/^\d\d:\d\d$/.test(time)) { setRes(null); return; }
    let live = true;
    setRes(null); setErr('');
    const tm = setTimeout(async () => {
      const T = nextAt(time);
      const list = origins.filter((s) => s.id !== dest.id);
      if (!list.length) { setErr('Start und Ziel sind gleich'); setRes([]); return; }
      const all = await Promise.allSettled(list.map((s) => api('/route', { from: s.id, to: dest.id, t: T, arr: mode === 'arr' ? 1 : null })));
      if (!live) return;
      if (all.every((x) => x.status === 'rejected')) { setErr(all[0]?.reason?.message || 'keine Verbindung'); setRes([]); return; }
      const best = new Map(); // gleiche erste Fahrt ab mehreren Haltestellen nur einmal
      for (const x of all) {
        if (x.status !== 'fulfilled') continue;
        for (const r of x.value.routes) {
          const l = ridesOf(r)[0];
          if (!l || routeDep(r) < nowS() - 60) continue;
          if (mode === 'arr' ? routeArr(r) > T + 60 : routeDep(r) < T - 60) continue;
          const k = `${l.line}|${l.stops[0].id}|${l.stops[0].plan}`;
          const o = best.get(k);
          if (!o || routeArr(r) < routeArr(o) || (routeArr(r) === routeArr(o) && ridesOf(r).length < ridesOf(o).length)) best.set(k, r);
        }
      }
      setRes([...best.values()]);
    }, 400);
    return () => { live = false; clearTimeout(tm); };
  }, [dest?.id, okey, time, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    if (!res) return null;
    const first = mode === 'arr' ? (a, b) => routeDep(b) - routeDep(a) : (a, b) => routeArr(a) - routeArr(b) || routeDep(b) - routeDep(a);
    return res.slice().sort(sort === 'few' ? (a, b) => ridesOf(a).length - ridesOf(b).length || first(a, b) : first);
  }, [res, sort, mode]);

  const switchMode = (m) => { if (m === mode) return; setMode(m); setTime(m === 'arr' ? soon(30) : hhmm(nowS())); };
  const custom = typeof from === 'object' ? from : null;
  const saved = custom && stops.some((s) => s.id === custom.id);

  return (
    <div className="planner">
      {from === 'pick'
        ? (
          <>
            <StopSearch label="Von" placeholder={back ? 'Wo bist du gerade?' : 'Start-Haltestelle'} autoFocus={back} onPick={(s) => setFrom({ id: s.id, name: s.name })} />
            {stops.length > 0 && !back && <button type="button" className="link" onClick={() => setFrom('all')}>Alle Haus-Haltestellen</button>}
          </>
        )
        : (
          <div className="dest">
            <span>Von <b>{custom ? shortName(custom.name) : stops.length === 1 ? shortName(stops[0].name) : 'allen Haus-Haltestellen'}</b></span>
            <button type="button" className="x" onClick={() => setFrom('pick')} aria-label="Start ändern" title="Start ändern"><Undo /></button>
          </div>
        )}
      {custom && !saved && (
        <button type="button" className="link" onClick={() => setStops((l) => (l.some((x) => x.id === custom.id) ? l : [...l, { id: custom.id, name: custom.name }]))}>
          + {shortName(custom.name)} zu Haus hinzufügen
        </button>
      )}
      {custom && saved && <p className="hint">{shortName(custom.name)} ist im Haus gespeichert.</p>}

      {fixedDest
        ? <div className="dest"><span>Nach <b>{shortName(fixedDest.name)}</b></span></div>
        : destSel
          ? (
            <div className="dest">
              <span>Ziel <b>{shortName(destSel.name)}</b></span>
              <button type="button" className="x" onClick={() => setDest(null)} aria-label="Ziel ändern" title="Ziel ändern"><Undo /></button>
            </div>
          )
          : <StopSearch label="Wohin?" placeholder="Ziel-Haltestelle" onPick={(s) => setDest({ id: s.id, name: s.name })} />}

      <div className="seg" role="group" aria-label="Zeit">
        <button type="button" className={mode === 'arr' ? 'on' : ''} onClick={() => switchMode('arr')}>Ankunft bis</button>
        <button type="button" className={mode === 'dep' ? 'on' : ''} onClick={() => switchMode('dep')}>Abfahrt ab</button>
      </div>
      <label className="field">
        <span>{mode === 'arr' ? 'Ankunft spätestens' : 'Abfahrt frühestens'}{tomorrow && ' (morgen)'}</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
      </label>

      {dest && origins.length > 0 && (
        <>
          <div className="seg" role="group" aria-label="Sortierung">
            <button type="button" className={sort !== 'few' ? 'on' : ''} onClick={() => setSort('best')}>{mode === 'arr' ? 'Späteste Abfahrt' : 'Früheste Ankunft'}</button>
            <button type="button" className={sort === 'few' ? 'on' : ''} onClick={() => setSort('few')}>Wenigste Umstiege</button>
          </div>
          {!list && <p className="hint pad">Suche Verbindungen ab {origins.length === 1 ? shortName(origins[0].name) : `${origins.length} Haltestellen`} …</p>}
          {list && !list.length && <p className="banner">Keine Verbindung gefunden{err && ` (${err})`}.</p>}
          {list?.length > 0 && (
            <ul className={`cards${back ? ' compact' : ''}`}>
              {list.slice(0, 8).map((r, i) => (
                <RouteCard key={i} r={r} now={now} onClick={() => setTrip(tripFromLeg(ridesOf(r)[0], dest, back ? { ret: true, invite } : {}))} />
              ))}
            </ul>
          )}
        </>
      )}
      {onCancel && <button type="button" className="ghost" onClick={onCancel}>Abbrechen</button>}
    </div>
  );
}

export function RouteCard({ r, now, onClick, sel }) {
  const rides = ridesOf(r), l = rides[0], s = l.stops[0];
  const late = s.rt && hhmm(s.rt) !== hhmm(s.plan);
  const c = countdown(tOf(s), now, false);
  const walk = r.legs[0].type === 'walk';
  return (
    <li>
      <button type="button" className={`card${sel ? ' sel' : ''}`} onClick={onClick}>
        <span className="line">{l.line}</span>
        <span className="what">
          <span className="dir">{walk && 'Fußweg · '}ab {shortName(s.name)}{s.platform && ` · Gleis ${s.platform}`}</span>
          <span className="times">
            <b className={late ? 'late' : s.rt ? 'rt' : ''}>{hhmm(tOf(s))}</b>{late && <s>{hhmm(s.plan)}</s>}
            <small>an {hhmm(routeArr(r))} · {rides.length > 1 ? `${rides.length - 1}× umsteigen` : 'direkt'}</small>
          </span>
        </span>
        <span className="count">{!c.past && <small>in</small>}<b>{c.text}</b>{c.unit && <small>{c.unit}</small>}</span>
      </button>
    </li>
  );
}
