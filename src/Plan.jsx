import { useEffect, useMemo, useState } from 'react';
import { api, countdown, hhmm, nextAt, nowS, ridesOf, routeArr, routeDep, shortName, tOf, tripFromLeg, useNow, useStored } from './lib.js';
import StopSearch from './StopSearch.jsx';
import { Undo } from './icons.jsx';

// Planen (leerer Sprung): Ziel + Ankunftszeit → Verbindungen ab allen Haltestellen aus dem Haus.
export default function Plan({ setTrip, onHome }) {
  const [stops] = useStored('stops', []);
  const [dest, setDest] = useState(null);
  const [time, setTime] = useState(() => hhmm(Math.ceil((nowS() + 1800) / 300) * 300));
  const [sort, setSort] = useStored('planSort', 'late'); // 'late' = späteste Abfahrt, 'few' = wenigste Umstiege
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const now = useNow();
  const target = time ? nextAt(time, now) : null;
  const tomorrow = target && target - now > 20 * 3600;

  useEffect(() => {
    if (!dest || !/^\d\d:\d\d$/.test(time)) { setRes(null); return; }
    let live = true;
    setRes(null); setErr('');
    const tm = setTimeout(async () => {
      const arr = nextAt(time);
      const from = stops.filter((s) => s.id !== dest.id);
      const all = await Promise.allSettled(from.map((s) => api('/route', { from: s.id, to: dest.id, t: arr, arr: 1 })));
      if (!live) return;
      if (all.every((x) => x.status === 'rejected')) { setErr(all[0]?.reason?.message || 'keine Verbindung'); setRes([]); return; }
      const best = new Map(); // gleiche erste Fahrt ab mehreren Haltestellen nur einmal
      for (const x of all) {
        if (x.status !== 'fulfilled') continue;
        for (const r of x.value.routes) {
          const l = ridesOf(r)[0];
          if (!l || routeArr(r) > arr + 60 || routeDep(r) < nowS() - 60) continue;
          const k = `${l.line}|${l.stops[0].id}|${l.stops[0].plan}`;
          const o = best.get(k);
          if (!o || routeArr(r) < routeArr(o) || (routeArr(r) === routeArr(o) && ridesOf(r).length < ridesOf(o).length)) best.set(k, r);
        }
      }
      setRes([...best.values()]);
    }, 400);
    return () => { live = false; clearTimeout(tm); };
  }, [dest?.id, time]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    if (!res) return null;
    const late = (a, b) => routeDep(b) - routeDep(a);
    return res.slice().sort(sort === 'few' ? (a, b) => ridesOf(a).length - ridesOf(b).length || late(a, b) : late);
  }, [res, sort]);

  if (!stops.length) {
    return (
      <section className="page empty">
        <h1>Sprung</h1>
        <p className="hint">Lege zuerst im Haus deine Haltestellen an. Von dort plant der Sprung deine Verbindungen.</p>
        <button type="button" className="primary" onClick={onHome}>Zu den Haltestellen</button>
      </section>
    );
  }

  return (
    <section className="page">
      <h1>Sprung planen</h1>
      {dest
        ? (
          <div className="dest">
            <span>Ziel <b>{shortName(dest.name)}</b></span>
            <button type="button" className="x" onClick={() => setDest(null)} aria-label="Ziel ändern" title="Ziel ändern"><Undo /></button>
          </div>
        )
        : <StopSearch label="Wohin?" placeholder="Ziel-Haltestelle" onPick={(s) => setDest({ id: s.id, name: s.name })} />}
      <label className="field">
        <span>Ankunft spätestens{tomorrow && ' (morgen)'}</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
      </label>

      {dest && (
        <>
          <div className="seg" role="group" aria-label="Sortierung">
            <button type="button" className={sort === 'late' ? 'on' : ''} onClick={() => setSort('late')}>Späteste Abfahrt</button>
            <button type="button" className={sort === 'few' ? 'on' : ''} onClick={() => setSort('few')}>Wenigste Umstiege</button>
          </div>
          {!list && <p className="hint pad">Suche Verbindungen ab {stops.length === 1 ? shortName(stops[0].name) : `${stops.length} Haltestellen`} …</p>}
          {list && !list.length && <p className="banner">Keine Verbindung gefunden, die bis {time} ankommt{err && ` (${err})`}.</p>}
          {list?.length > 0 && (
            <ul className="cards">
              {list.map((r, i) => <RouteCard key={i} r={r} now={now} onClick={() => setTrip(tripFromLeg(ridesOf(r)[0], dest))} />)}
            </ul>
          )}
        </>
      )}

      <p className="hint small">Nur schauen, wann die Bahn kommt? Das geht im Haus – eine Bahn antippen startet den Sprung auch von dort.</p>
    </section>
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
