import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import { displayDate, money } from './format.js';
import { ranges } from './portfolio.js';

const left = 55;
const right = 12;
const top = 15;
const bottom = 29;
const axisFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export function HistoryChart({ points, range, setRange, theme }) {
  const canvas = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [cursor, setCursor] = useState(null);
  const { width, height } = size;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [points.length >= 2]);

  useEffect(() => {
    if (!width || !height || points.length < 2) return;
    const element = canvas.current;
    if (!element) return;
    const dpr = window.devicePixelRatio || 1;
    element.width = Math.round(width * dpr);
    element.height = Math.round(height * dpr);
    const ctx = element.getContext('2d');
    ctx.scale(dpr, dpr);
    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = (max - min || max * 0.06 || 20) * 0.24;
    const lower = Math.max(0, min - pad);
    const upper = max + pad;
    const x = (i) => left + i / (points.length - 1) * (width - left - right);
    const y = (v) => top + (upper - v) / (upper - lower) * (height - top - bottom);

    const styles = getComputedStyle(element);
    const color = (token) => styles.getPropertyValue(token).trim();
    ctx.font = '12px DM Sans, system-ui, sans-serif';
    ctx.fillStyle = color('--muted');
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = color('--line');
    ctx.setLineDash([4, 4]);
    for (let index = 0; index <= 3; index++) {
      const value = upper - (upper - lower) * index / 3;
      const position = y(value);
      ctx.textAlign = 'left';
      ctx.fillText(`$${axisFormat.format(value)}`, 1, position);
      ctx.beginPath();
      ctx.moveTo(left, position);
      ctx.lineTo(width - right, position);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const labels = Math.min(points.length, width > 620 ? 6 : width > 340 ? 4 : 3);
    for (let index = 0; index < labels; index++) {
      const point = Math.round(index / (labels - 1) * (points.length - 1));
      ctx.textAlign = index === 0 ? 'left' : index === labels - 1 ? 'right' : 'center';
      ctx.fillText(displayDate(points[point].date, { month: 'short', day: 'numeric' }), x(point), height - 5);
    }

    const gradient = ctx.createLinearGradient(0, top, 0, height - bottom);
    gradient.addColorStop(0, color('--chart-fill-top'));
    gradient.addColorStop(1, color('--chart-fill-bottom'));
    ctx.beginPath();
    ctx.moveTo(x(0), height - bottom);
    points.forEach((point, index) => ctx.lineTo(x(index), y(point.value)));
    ctx.lineTo(x(points.length - 1), height - bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.beginPath();
    points.forEach((point, index) => ctx[index === 0 ? 'moveTo' : 'lineTo'](x(index), y(point.value)));
    ctx.strokeStyle = color('--chart-stroke');
    ctx.lineWidth = 2.25;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    const active = Math.min(cursor ?? points.length - 1, points.length - 1);
    if (cursor != null) {
      ctx.beginPath();
      ctx.moveTo(x(active), top);
      ctx.lineTo(x(active), height - bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#8aad9c';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x(active), y(points[active].value), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color('--chart-stroke');
    ctx.fill();
    ctx.strokeStyle = color('--surface');
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }, [points, width, height, cursor, theme]);

  const active = cursor == null ? null : points[cursor];
  return (
    <section className="panel history-panel" aria-labelledby="history-title">
      <div className="panel-heading">
        <div><h2 id="history-title">Holdings value</h2><p>Market value over time, excluding cash</p></div>
        <div className="range-picker" aria-label="Chart range">
          {Object.keys(ranges).map((option) => (
            <button key={option} type="button" aria-pressed={option === range} onClick={() => {
              setCursor(null);
              setRange(option);
            }}>{option}</button>
          ))}
        </div>
      </div>
      <div className="chart-frame">
        {points.length >= 2 ? (
          <>
            <canvas ref={canvas} role="img"
              aria-label={`Holdings value from ${money(points[0].value)} to ${money(points.at(-1).value)} over the selected period`}
              onPointerMove={(event) => {
                const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
                const fraction = Math.min(1, Math.max(0, (offset - left) / (width - left - right)));
                setCursor(Math.round(fraction * (points.length - 1)));
              }}
              onPointerLeave={() => setCursor(null)} />
            {active && <div className="chart-tooltip" style={{
              left: Math.min(width - 114, left + cursor / (points.length - 1) * (width - left - right)),
            }}><span>{displayDate(active.date)}</span><strong>{money(active.value)}</strong></div>}
          </>
        ) : (
          <div className="chart-empty"><ChartNoAxesCombined size={25} /><p>Chart appears when two days of pricing and holdings history overlap.</p></div>
        )}
      </div>
    </section>
  );
}
