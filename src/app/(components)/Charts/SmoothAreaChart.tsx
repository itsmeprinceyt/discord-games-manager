"use client";
import React, { useId, useMemo, useState } from "react";
import { useElementWidth } from "../../../hooks/useElementWidth";
import {
  buildAreaPath,
  buildMonotonePath,
  labelStride,
  niceTicks,
  scalePoints,
} from "./chart.util";

export interface ChartPoint {
  label: string;
  value: number;
  title?: string;
  detail?: string;
}

export interface SmoothAreaChartProps {
  data: ChartPoint[];
  height?: number;
  color?: string;
  formatValue: (value: number) => string;
  formatAxis?: (value: number) => string;
  /** Points from this index onwards are drawn as a dashed, empty tail. */
  futureFromIndex?: number;
  emptyText?: string;
  ariaLabel?: string;
  className?: string;
  /** Minimum pixels per x label before labels start thinning out. */
  minLabelWidth?: number;
}

const PADDING = { top: 12, right: 16, bottom: 24, left: 56 };

export default function SmoothAreaChart({
  data,
  height = 240,
  color = "#3b82f6",
  formatValue,
  formatAxis,
  futureFromIndex,
  emptyText = "No data for this period yet",
  ariaLabel = "Income chart",
  className = "",
  minLabelWidth = 34,
}: SmoothAreaChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [hovered, setHovered] = useState<number | null>(null);
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const values = useMemo(
    () => data.map((point) => Math.max(point.value, 0)),
    [data]
  );

  const maxValue = Math.max(...values, 0);
  const ticks = useMemo(() => niceTicks(maxValue, 4), [maxValue]);
  const topValue = ticks[ticks.length - 1] || 1;

  const plotWidth = Math.max(width - PADDING.left - PADDING.right, 0);
  const plotHeight = Math.max(height - PADDING.top - PADDING.bottom, 0);
  const baselineY = PADDING.top + plotHeight;

  const points = scalePoints(values, plotWidth, plotHeight, topValue).map(
    (point) => ({
      x: point.x + PADDING.left,
      y: point.y + PADDING.top,
    })
  );

  const splitIndex =
    futureFromIndex !== undefined &&
    futureFromIndex >= 0 &&
    futureFromIndex < points.length
      ? futureFromIndex
      : null;

  const solidPoints =
    splitIndex === null ? points : points.slice(0, splitIndex + 1);
  const futurePoints = splitIndex === null ? [] : points.slice(splitIndex);

  const linePath = buildMonotonePath(solidPoints);
  const futurePath = buildMonotonePath(futurePoints);
  const areaPath = buildAreaPath(linePath, solidPoints, baselineY);

  const axisFormatter = formatAxis ?? formatValue;
  const stride =
    plotWidth > 0 ? labelStride(data.length, plotWidth, minLabelWidth) : 1;
  const hoveredPoint = hovered !== null ? points[hovered] : null;
  const hoveredData = hovered !== null ? data[hovered] : null;

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (plotWidth <= 0 || data.length === 0) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left - PADDING.left;

    if (x < 0 || x > plotWidth) {
      setHovered(null);
      return;
    }

    const step =
      points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;
    const index = Math.round(x / (step || 1));

    setHovered(Math.max(0, Math.min(index, data.length - 1)));
  };

  const tooltipLeft = hoveredPoint
    ? Math.min(Math.max(hoveredPoint.x - 72, 8), Math.max(width - 152, 8))
    : 0;
  const tooltipTop = hoveredPoint
    ? Math.min(Math.max(hoveredPoint.y - 66, 6), Math.max(height - 76, 6))
    : 0;

  return (
    <div
      ref={ref}
      className={`relative w-full ${className}`}
      style={{ height, touchAction: "pan-y" }}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHovered(null)}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.38} />
              <stop offset="55%" stopColor={color} stopOpacity={0.14} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

          {ticks.map((tick) => {
            const y = baselineY - (tick / topValue) * plotHeight;

            return (
              <g key={`grid-${tick}`}>
                <line
                  x1={PADDING.left}
                  y1={y}
                  x2={PADDING.left + plotWidth}
                  y2={y}
                  stroke="#292524"
                  strokeWidth={1}
                />
                <text
                  x={PADDING.left - 10}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-stone-500 text-[10px]"
                >
                  {axisFormatter(tick)}
                </text>
              </g>
            );
          })}

          <line
            x1={PADDING.left}
            y1={baselineY}
            x2={PADDING.left + plotWidth}
            y2={baselineY}
            stroke="#3f3f46"
            strokeWidth={1}
          />

          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          )}

          {futurePath && (
            <path
              d={futurePath}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              opacity={0.45}
              strokeLinecap="round"
            />
          )}

          {data.map((point, index) => {
            const showLabel =
              index % stride === 0 ||
              index === 0 ||
              index === data.length - 1;

            if (!showLabel) return null;

            return (
              <text
                key={`x-${point.label}-${index}`}
                x={points[index].x}
                y={height - 6}
                textAnchor="middle"
                className="fill-stone-500 text-[10px]"
              >
                {point.label}
              </text>
            );
          })}

          {hoveredPoint && (
            <g>
              <line
                x1={hoveredPoint.x}
                y1={PADDING.top}
                x2={hoveredPoint.x}
                y2={baselineY}
                stroke="#57534e"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <circle
                cx={hoveredPoint.x}
                cy={hoveredPoint.y}
                r={3.5}
                fill={color}
                stroke="#0c0a09"
                strokeWidth={1.5}
              />
            </g>
          )}
        </svg>
      )}

      {width > 0 && maxValue === 0 && emptyText && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-stone-600">
          {emptyText}
        </p>
      )}

      {hoveredData && hoveredPoint && (
        <div
          className="pointer-events-none absolute z-10 w-36 rounded-lg border border-stone-700 bg-stone-900 p-2.5 shadow-xl"
          style={{ left: tooltipLeft, top: tooltipTop }}
        >
          <p className="text-[11px] text-stone-400">
            {hoveredData.title ?? hoveredData.label}
          </p>
          <p className="text-sm font-medium text-white">
            {formatValue(hoveredData.value)}
          </p>
          {hoveredData.detail && (
            <p className="text-[11px] text-stone-500">{hoveredData.detail}</p>
          )}
        </div>
      )}
    </div>
  );
}

