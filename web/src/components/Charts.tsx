import React, { useMemo, useRef, useState } from 'react';

export function LineChart({ values, labels }: { values: number[]; labels?: string[] }) {
  const width = 640;
  const height = 260;
  const padding = 24;
  const max = Math.max(...values, 1);
  const count = values.length || 1;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const points = useMemo(() => {
    return values.map((v, i) => {
      const x = padding + (i / Math.max(count - 1, 1)) * (width - padding * 2);
      const y = height - padding - (v / max) * (height - padding * 2);
      return [x, y] as const;
    });
  }, [values, count, max]);

  const path = points.map((p, i) => (i === 0 ? `M ${p[0]},${p[1]}` : `L ${p[0]},${p[1]}`)).join(' ');
  const area = `${path} L ${width - padding},${height - padding} L ${padding},${height - padding} Z`;
  const grid = [0.2, 0.4, 0.6, 0.8].map((t) => padding + t * (height - padding * 2));
  const lastPoint = points[points.length - 1];
  const monthLabels = labels && labels.length === values.length ? labels : [];

  function handleMove(event: React.MouseEvent<SVGSVGElement>) {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const clampedX = Math.max(padding, Math.min(x, width - padding));
    const ratio = (clampedX - padding) / (width - padding * 2);
    const idx = Math.round(ratio * Math.max(count - 1, 1));
    const point = points[idx];
    if (!point) return;
    setHoverIndex(idx);
    setHoverPos({ x: point[0], y: point[1] });
  }

  function handleLeave() {
    setHoverIndex(null);
    setHoverPos(null);
  }

  return (
    <div className="chart-wrap" ref={containerRef}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart"
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
      >
        <defs>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#43e6b2" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#9b7bff" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id="line" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#43e6b2" />
            <stop offset="100%" stopColor="#9b7bff" />
          </linearGradient>
          <linearGradient id="line-soft" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#43e6b2" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#9b7bff" stopOpacity="0.25" />
          </linearGradient>
        </defs>
        {grid.map((y, i) => (
          <line
            key={i}
            x1={padding}
            y1={y}
            x2={width - padding}
            y2={y}
            stroke="rgba(148, 163, 184, 0.18)"
            strokeDasharray="4 6"
          />
        ))}
        <line
          x1={padding}
          y1={height - padding}
          x2={width - padding}
          y2={height - padding}
          stroke="rgba(148, 163, 184, 0.2)"
        />
        <path d={area} fill="url(#area)" />
        <path d={path} fill="none" stroke="url(#line-soft)" strokeWidth={6} strokeLinecap="round" filter="url(#glow)" />
        <path d={path} fill="none" stroke="url(#line)" strokeWidth={3.2} strokeLinecap="round" />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p[0]}
            cy={p[1]}
            r={3.6}
            fill="#0b0f14"
            stroke="#43e6b2"
            strokeWidth={2}
          />
        ))}
        {lastPoint && (
          <>
            <circle cx={lastPoint[0]} cy={lastPoint[1]} r={7} fill="none" stroke="#9b7bff" strokeWidth={2} />
            <circle cx={lastPoint[0]} cy={lastPoint[1]} r={3} fill="#43e6b2" />
          </>
        )}
        {monthLabels.length > 0 &&
          points.map((p, i) => (
            <text
              key={`lbl-${i}`}
              x={p[0]}
              y={height - 6}
              textAnchor="middle"
              className="chart-label"
            >
              {monthLabels[i]}
            </text>
          ))}
      </svg>
      {hoverIndex !== null && hoverPos && (
        <div
          className="chart-tooltip"
          style={{ left: hoverPos.x, top: hoverPos.y }}
        >
          <div className="chart-tooltip__label">
            {monthLabels[hoverIndex] || `M${hoverIndex + 1}`}
          </div>
          <div className="chart-tooltip__value">
            {formatCurrency(values[hoverIndex] || 0)}
          </div>
        </div>
      )}
    </div>
  );
}

export function DonutChart({ data }: { data: { label: string; value: number }[] }) {
  const total = data.reduce((acc, d) => acc + d.value, 0);
  const hasData = total > 0;
  const safeTotal = hasData ? total : 1;
  const radius = 90;
  const cx = 120;
  const cy = 120;
  const colors = ['#43e6b2', '#9b7bff', '#6eaaff', '#ffb454', '#f471b5'];
  let start = -90;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  function percent(value: number) {
    return hasData ? Math.round((value / total) * 100) : 0;
  }

  return (
    <div className="donut donut--premium" onMouseLeave={() => setHoverIndex(null)}>
      <div className="donut-wrap">
        <svg viewBox="0 0 240 240" className="donut-chart">
          <circle cx={cx} cy={cy} r={radius} fill="#0e141c" stroke="rgba(148, 163, 184, 0.18)" strokeWidth={2} />
          {hasData && data.map((d, i) => {
          const angle = (d.value / safeTotal) * 360;
          const end = start + angle;
          const large = angle > 180 ? 1 : 0;
          const startRad = (Math.PI / 180) * start;
          const endRad = (Math.PI / 180) * end;
          const x1 = cx + radius * Math.cos(startRad);
          const y1 = cy + radius * Math.sin(startRad);
          const x2 = cx + radius * Math.cos(endRad);
          const y2 = cy + radius * Math.sin(endRad);
          const path = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
          start = end;
          return (
            <path
              key={i}
              d={path}
              fill={colors[i % colors.length]}
              onMouseEnter={() => setHoverIndex(i)}
            />
          );
        })}
        </svg>
        <div className="donut-center">
          <div className="donut-center__label">
            {hoverIndex === null ? 'Totale' : data[hoverIndex]?.label}
          </div>
          <div className="donut-center__value">
            {formatCurrency(hoverIndex === null ? total : data[hoverIndex]?.value || 0)}
          </div>
          <div className="donut-center__sub">
            {hoverIndex === null
              ? (hasData ? '100%' : '0%')
              : `${percent(data[hoverIndex]?.value || 0)}%`}
          </div>
        </div>
      </div>
      <div className="donut-legend">
        {data.map((d, i) => (
          <div
            key={d.label}
            className={`legend-row ${hoverIndex === i ? 'active' : ''}`}
            onMouseEnter={() => setHoverIndex(i)}
          >
            <span className="legend-dot" style={{ background: colors[i % colors.length] }} />
            <span className="legend-label">{d.label}</span>
            <span className="legend-value">
              {formatCurrency(d.value)} · {percent(d.value)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function formatCurrency(value: number | string) {
  const raw = typeof value === 'string' ? value.replace(/[^\d.-]/g, '') : value;
  const num = typeof raw === 'number' ? raw : Number(raw);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  return `€ ${safe.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}
