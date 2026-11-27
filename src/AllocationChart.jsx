import { useState } from 'react';
import { money, percent } from './format.js';

const tickerColors = ['#20775b', '#75af94', '#b1c783', '#7394b8', '#b387a9', '#c48c51', '#58a5a8', '#a49bce'];

function segmentAtPointer(event, segments) {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - left) / width - 0.5;
  const y = (event.clientY - top) / height - 0.5;
  const radius = Math.hypot(x, y);
  // The center disk is 76% of the ring's diameter.
  if (radius < 0.38 || radius > 0.5) return null;
  const angle = Math.atan2(x, -y) / (2 * Math.PI);
  const fraction = (angle + 1) % 1;
  return segments.find(({ end }) => fraction < end) ?? null;
}

export function AllocationChart({ accounts, tickers, invested, accountColors }) {
  const [groupBy, setGroupBy] = useState('ticker');
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);

  const entries = groupBy === 'ticker'
    ? tickers.map(({ symbol, value }, index) => ({
        id: symbol, label: symbol, value, color: tickerColors[index % tickerColors.length],
      }))
    : accounts.map(({ id, name, invested: value }) => ({ id, label: name, value, color: accountColors.get(id) }));
  const segments = [];
  let offset = 0;
  for (const entry of entries) {
    if (!(entry.value > 0) || !(invested > 0)) continue;
    const weight = entry.value / invested;
    segments.push({ ...entry, weight, start: offset, end: offset + weight });
    offset += weight;
  }
  if (segments.length) segments.at(-1).end = 1;

  const active = segments.find(({ id }) => id === hovered) ?? segments.find(({ id }) => id === selected);
  const gradient = segments.map(({ id, color, start, end }) => {
    const fill = active && active.id !== id ? `color-mix(in srgb, ${color} 32%, var(--surface))` : color;
    return `${fill} ${start * 100}% ${end * 100}%`;
  }).join(', ');
  const pinned = segments.find(({ id }) => id === selected);

  function select(id) {
    setSelected((current) => current === id ? null : id);
  }

  function changeGroup(group) {
    if (groupBy === group) return;
    setGroupBy(group);
    setSelected(null);
    setHovered(null);
  }

  return (
    <section className="panel allocation-panel" aria-labelledby="allocation-title">
      <div className="panel-heading">
        <div><h2 id="allocation-title">Allocation</h2><p>Priced holdings, excluding cash</p></div>
        <div className="range-picker allocation-picker" role="group" aria-label="Allocation grouping">
          <button type="button" aria-pressed={groupBy === 'ticker'} onClick={() => changeGroup('ticker')}>Ticker</button>
          <button type="button" aria-pressed={groupBy === 'brokerage'} onClick={() => changeGroup('brokerage')}>Brokerage</button>
        </div>
      </div>
      <div className="allocation-donut" style={{ background: gradient ? `conic-gradient(${gradient})` : undefined }}
        aria-hidden="true" data-interactive={segments.length ? '' : undefined}
        onPointerMove={(event) => {
          if (event.pointerType !== 'touch') setHovered(segmentAtPointer(event, segments)?.id ?? null);
        }}
        onPointerLeave={() => setHovered(null)}
        onClick={(event) => select(segmentAtPointer(event, segments)?.id ?? null)}>
        <div className="allocation-center">
          <span className="allocation-center-label">{active?.label ?? 'Invested value'}</span>
          <strong>{money(active?.value ?? invested)}</strong>
          {active && <span>{percent(active.weight * 100)} of invested value</span>}
        </div>
      </div>
      <div className="allocation-list" role="group" aria-label="Allocation slices"
        onPointerLeave={() => setHovered(null)}>
        {segments.map(({ id, label, color, weight, value }) => (
          <button key={id} type="button" className="allocation-row" aria-pressed={id === selected}
            aria-label={`${label}, ${money(value)}, ${percent(weight * 100)}`}
            title={label} onPointerEnter={(event) => {
              if (event.pointerType !== 'touch') setHovered(id);
            }} onClick={() => select(id)}>
            <span className="account-dot" style={{ background: color }} />
            <span className="allocation-name">{label}</span>
            <strong>{percent(weight * 100)}</strong>
          </button>
        ))}
        {!segments.length && <p className="allocation-empty">Allocation appears when holdings have market prices.</p>}
      </div>
      <span className="sr-only" role="status">
        {pinned ? `${pinned.label}: ${money(pinned.value)}, ${percent(pinned.weight * 100)} of invested value`
          : `Total invested value: ${money(invested)}`}
      </span>
    </section>
  );
}
