import React, { useRef, useEffect, useState, useMemo } from 'react';
import * as d3 from 'd3';
import {
  TrendingUp,
  DollarSign,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  BarChart3,
  LineChart as LineChartIcon,
  RefreshCw,
  Info
} from 'lucide-react';
import { SchoolStoreData, FeePayment } from '../types';
import { useTheme } from '../context/ThemeContext';

interface D3FeePaymentTrendsChartProps {
  store: SchoolStoreData;
  onOpenCollectModal?: () => void;
}

interface MonthlyTrendPoint {
  key: string;
  month: string;
  shortMonth: string;
  target: number;
  actual: number;
  variance: number; // actual - target
  rate: number; // (actual / target) * 100
  transactionsCount: number;
}

export const D3FeePaymentTrendsChart: React.FC<D3FeePaymentTrendsChartProps> = ({
  store,
  onOpenCollectModal
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(900);
  const [chartMode, setChartMode] = useState<'line' | 'bar'>('line');
  const [hoveredPoint, setHoveredPoint] = useState<MonthlyTrendPoint | null>(null);

  // 1. Calculate Monthly Trend Points comparing Target vs Actual from real store payments
  const monthlyData: MonthlyTrendPoint[] = useMemo(() => {
    const months = [
      { key: '04', month: 'Apr 2026', short: 'Apr' },
      { key: '05', month: 'May 2026', short: 'May' },
      { key: '06', month: 'Jun 2026', short: 'Jun' },
      { key: '07', month: 'Jul 2026', short: 'Jul' },
      { key: '08', month: 'Aug 2026', short: 'Aug' },
      { key: '09', month: 'Sep 2026', short: 'Sep' },
      { key: '10', month: 'Oct 2026', short: 'Oct' },
      { key: '11', month: 'Nov 2026', short: 'Nov' },
      { key: '12', month: 'Dec 2026', short: 'Dec' },
      { key: '01', month: 'Jan 2027', short: 'Jan' },
      { key: '02', month: 'Feb 2027', short: 'Feb' },
      { key: '03', month: 'Mar 2027', short: 'Mar' },
    ];

    const safePayments = Array.isArray(store?.payments) ? store.payments : [];

    return months.map(m => {
      // Find actual recorded payments in this month
      const paymentsInMonth = safePayments.filter(p => {
        if (!p?.date) return false;
        const parts = p.date.split('-');
        return parts[1] === m.key;
      });

      const recordedPaid = paymentsInMonth.reduce((acc, p) => acc + (p?.paidAmount || 0), 0);
      const recordedDue = paymentsInMonth.reduce((acc, p) => acc + (p?.dueAmount || 0), 0);
      const actual = recordedPaid;
      const target = recordedPaid + recordedDue;
      const variance = actual - target;
      const rate = target > 0 ? Math.round((actual / target) * 100) : 0;

      return {
        key: m.key,
        month: m.month,
        shortMonth: m.short,
        target,
        actual,
        variance,
        rate,
        transactionsCount: paymentsInMonth.length
      };
    });
  }, [store?.payments]);

  // Overall Financial Health KPIs
  const totalTarget = useMemo(() => monthlyData.reduce((acc, m) => acc + m.target, 0), [monthlyData]);
  const totalActual = useMemo(() => monthlyData.reduce((acc, m) => acc + m.actual, 0), [monthlyData]);
  const totalVariance = totalActual - totalTarget;
  const overallRealizationRate = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 100) : 0;

  const hasPaymentData = totalTarget > 0 || totalActual > 0;
  const bestMonth = useMemo(() => {
    const sorted = [...monthlyData].filter(m => m.actual > 0).sort((a, b) => b.actual - a.actual);
    return sorted[0] || null;
  }, [monthlyData]);

  // Resize listener
  useEffect(() => {
    const handleResize = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.clientWidth);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 2. D3 RENDER PIPELINE
  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove(); // Clear previous draw

    const width = containerWidth;
    const height = 340;
    const margin = { top: 30, right: 30, bottom: 40, left: 65 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    // Gradients Definition
    const defs = svg.append('defs');

    // Actual Collection Area Gradient
    const actualGradient = defs
      .append('linearGradient')
      .attr('id', 'd3ActualAreaGrad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');

    actualGradient
      .append('stop')
      .attr('offset', '0%')
      .attr('stop-color', '#10b981')
      .attr('stop-opacity', isDark ? 0.35 : 0.25);

    actualGradient
      .append('stop')
      .attr('offset', '100%')
      .attr('stop-color', '#10b981')
      .attr('stop-opacity', 0.0);

    // Glow Filter
    const filter = defs.append('filter').attr('id', 'glow');
    filter
      .append('feGaussianBlur')
      .attr('stdDeviation', '3')
      .attr('result', 'coloredBlur');
    const feMerge = filter.append('feMerge');
    feMerge.append('feMergeNode').attr('in', 'coloredBlur');
    feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

    // D3 Scales
    const xScale = d3
      .scalePoint<string>()
      .domain(monthlyData.map(d => d.shortMonth))
      .range([0, innerWidth])
      .padding(0.4);

    const xBandScale = d3
      .scaleBand<string>()
      .domain(monthlyData.map(d => d.shortMonth))
      .range([0, innerWidth])
      .padding(0.25);

    const maxVal = d3.max(monthlyData, d => Math.max(d.target, d.actual)) || 1000;
    const yScale = d3
      .scaleLinear()
      .domain([0, maxVal * 1.15])
      .range([innerHeight, 0])
      .nice();

    // D3 Gridlines
    const yGrid = d3
      .axisLeft(yScale)
      .tickSize(-innerWidth)
      .tickFormat(() => '')
      .ticks(5);

    g.append('g')
      .attr('class', 'grid')
      .call(yGrid)
      .selectAll('line')
      .attr('stroke', isDark ? '#1e293b' : '#f1f5f9')
      .attr('stroke-dasharray', '3 3');

    g.select('.grid .domain').remove();

    // D3 Axes
    const xAxis = d3.axisBottom(chartMode === 'bar' ? xBandScale : (xScale as any)).tickSize(6);
    const yAxis = d3
      .axisLeft(yScale)
      .ticks(5)
      .tickFormat(d => `₹${(Number(d) / 1000).toFixed(0)}k`);

    const xAxisGroup = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);

    xAxisGroup
      .selectAll('text')
      .attr('fill', isDark ? '#94a3b8' : '#64748b')
      .attr('font-size', '11px')
      .attr('font-weight', '600');

    xAxisGroup.select('.domain').attr('stroke', isDark ? '#334155' : '#cbd5e1');

    const yAxisGroup = g.append('g').call(yAxis);
    yAxisGroup
      .selectAll('text')
      .attr('fill', isDark ? '#94a3b8' : '#64748b')
      .attr('font-size', '10.5px')
      .attr('font-family', 'monospace');

    yAxisGroup.select('.domain').remove();

    if (chartMode === 'line') {
      // 1. D3 LINE / AREA CHART RENDERING
      const areaGenerator = d3
        .area<MonthlyTrendPoint>()
        .x(d => xScale(d.shortMonth) || 0)
        .y0(innerHeight)
        .y1(d => yScale(d.actual))
        .curve(d3.curveMonotoneX);

      // Draw Area under Actual Income
      g.append('path')
        .datum(monthlyData)
        .attr('fill', 'url(#d3ActualAreaGrad)')
        .attr('d', areaGenerator);

      // Target Line (Dashed Orange/Amber line)
      const targetLineGen = d3
        .line<MonthlyTrendPoint>()
        .x(d => xScale(d.shortMonth) || 0)
        .y(d => yScale(d.target))
        .curve(d3.curveMonotoneX);

      const targetPath = g
        .append('path')
        .datum(monthlyData)
        .attr('fill', 'none')
        .attr('stroke', '#f59e0b')
        .attr('stroke-width', 2)
        .attr('stroke-dasharray', '5 4')
        .attr('d', targetLineGen);

      // Animate Target Line
      const targetLength = (targetPath.node() as SVGPathElement)?.getTotalLength() || 1000;
      targetPath
        .attr('stroke-dasharray', `${targetLength} ${targetLength}`)
        .attr('stroke-dashoffset', targetLength)
        .transition()
        .duration(900)
        .ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0)
        .on('end', () => {
          targetPath.attr('stroke-dasharray', '5 4');
        });

      // Actual Line (Solid Emerald Line)
      const actualLineGen = d3
        .line<MonthlyTrendPoint>()
        .x(d => xScale(d.shortMonth) || 0)
        .y(d => yScale(d.actual))
        .curve(d3.curveMonotoneX);

      const actualPath = g
        .append('path')
        .datum(monthlyData)
        .attr('fill', 'none')
        .attr('stroke', '#10b981')
        .attr('stroke-width', 3)
        .attr('filter', 'url(#glow)')
        .attr('d', actualLineGen);

      // Animate Actual Line
      const actualLength = (actualPath.node() as SVGPathElement)?.getTotalLength() || 1000;
      actualPath
        .attr('stroke-dasharray', `${actualLength} ${actualLength}`)
        .attr('stroke-dashoffset', actualLength)
        .transition()
        .duration(1100)
        .ease(d3.easeCubicOut)
        .attr('stroke-dashoffset', 0);

      // Data Points for Target Line
      g.selectAll('.target-point')
        .data(monthlyData)
        .enter()
        .append('circle')
        .attr('class', 'target-point')
        .attr('cx', d => xScale(d.shortMonth) || 0)
        .attr('cy', d => yScale(d.target))
        .attr('r', 3.5)
        .attr('fill', isDark ? '#031124' : '#ffffff')
        .attr('stroke', '#f59e0b')
        .attr('stroke-width', 2);

      // Data Points for Actual Line
      g.selectAll('.actual-point')
        .data(monthlyData)
        .enter()
        .append('circle')
        .attr('class', 'actual-point')
        .attr('cx', d => xScale(d.shortMonth) || 0)
        .attr('cy', d => yScale(d.actual))
        .attr('r', 4.5)
        .attr('fill', '#10b981')
        .attr('stroke', isDark ? '#031124' : '#ffffff')
        .attr('stroke-width', 2);
    } else {
      // 2. D3 GROUPED BAR CHART RENDERING (Target vs Actual)
      const subBandScale = d3
        .scaleBand()
        .domain(['target', 'actual'])
        .range([0, xBandScale.bandwidth()])
        .padding(0.1);

      const barGroups = g
        .selectAll('.bar-group')
        .data(monthlyData)
        .enter()
        .append('g')
        .attr('class', 'bar-group')
        .attr('transform', d => `translate(${xBandScale(d.shortMonth)},0)`);

      // Target Bar
      barGroups
        .append('rect')
        .attr('x', () => subBandScale('target') || 0)
        .attr('y', innerHeight)
        .attr('width', subBandScale.bandwidth())
        .attr('height', 0)
        .attr('fill', '#f59e0b')
        .attr('rx', 4)
        .transition()
        .duration(700)
        .attr('y', d => yScale(d.target))
        .attr('height', d => innerHeight - yScale(d.target));

      // Actual Bar
      barGroups
        .append('rect')
        .attr('x', () => subBandScale('actual') || 0)
        .attr('y', innerHeight)
        .attr('width', subBandScale.bandwidth())
        .attr('height', 0)
        .attr('fill', '#10b981')
        .attr('rx', 4)
        .transition()
        .duration(850)
        .attr('y', d => yScale(d.actual))
        .attr('height', d => innerHeight - yScale(d.actual));
    }

    // 3. INTERACTIVE HOVER OVERLAY (Crosshair & Tooltip Trigger)
    const overlay = g
      .append('rect')
      .attr('class', 'overlay')
      .attr('width', innerWidth)
      .attr('height', innerHeight)
      .attr('fill', 'transparent')
      .attr('cursor', 'crosshair');

    overlay.on('mousemove', (event) => {
      const [pointerX] = d3.pointer(event);
      let closest: MonthlyTrendPoint = monthlyData[0];
      let minDistance = Infinity;

      monthlyData.forEach(d => {
        const xPos = chartMode === 'bar'
          ? (xBandScale(d.shortMonth) || 0) + xBandScale.bandwidth() / 2
          : xScale(d.shortMonth) || 0;
        const dist = Math.abs(xPos - pointerX);
        if (dist < minDistance) {
          minDistance = dist;
          closest = d;
        }
      });

      setHoveredPoint(closest);
    });

    overlay.on('mouseleave', () => {
      setHoveredPoint(null);
    });

  }, [monthlyData, containerWidth, chartMode, isDark]);

  return (
    <div className={`p-5 rounded-3xl border transition-all ${
      isDark ? 'bg-[#031124] border-slate-800 shadow-xl' : 'bg-white border-slate-200 shadow-sm'
    }`}>
      {/* Header & Chart Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className={`text-base font-black tracking-tight font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Fee Payment Trends (D3.js Visualization)
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 font-bold text-[10px] uppercase tracking-wider border border-sky-500/30">
                Target vs Actual
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monthly revenue collection target benchmark vs. actual income realized across the 12-month academic year.
            </p>
          </div>
        </div>

        {/* Action Controls & Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              onClick={() => setChartMode('line')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                chartMode === 'line'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <LineChartIcon className="w-3.5 h-3.5" />
              <span>Trend Lines</span>
            </button>
            <button
              onClick={() => setChartMode('bar')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                chartMode === 'bar'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Grouped Bars</span>
            </button>
          </div>

          {onOpenCollectModal && (
            <button
              onClick={onOpenCollectModal}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-sm flex items-center gap-1.5 transition-all"
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>Collect Fee</span>
            </button>
          )}
        </div>
      </div>

      {/* Financial Health Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 py-4">
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Total Annual Target
          </span>
          <div className="text-xl font-black font-['Outfit'] text-amber-500 mt-0.5">
            ₹{totalTarget.toLocaleString()}
          </div>
          <span className="text-[10.5px] text-slate-400">12-Month Projected Benchmark</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Actual Realized Income
          </span>
          <div className="text-xl font-black font-['Outfit'] text-emerald-400 mt-0.5">
            ₹{totalActual.toLocaleString()}
          </div>
          <span className="text-[10.5px] text-emerald-500 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> {overallRealizationRate}% Realization Rate
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Net Target Variance
          </span>
          <div className={`text-xl font-black font-['Outfit'] mt-0.5 flex items-center gap-1 ${
            totalVariance >= 0 ? 'text-emerald-400' : 'text-rose-400'
          }`}>
            {totalVariance >= 0 ? '+' : '-'}₹{Math.abs(totalVariance).toLocaleString()}
          </div>
          <span className="text-[10.5px] text-slate-400">
            {totalVariance >= 0 ? 'Surplus over Target' : 'Deficit to Collect'}
          </span>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Top Performing Month
          </span>
          <div className="text-xl font-black font-['Outfit'] text-sky-400 mt-0.5">
            {bestMonth ? `${bestMonth.month.split(' ')[0]} (${bestMonth.rate}%)` : '—'}
          </div>
          <span className="text-[10.5px] text-slate-400">
            {bestMonth ? `₹${bestMonth.actual.toLocaleString()} collected` : 'No collections recorded yet'}
          </span>
        </div>
      </div>

      {/* D3 SVG Chart Container */}
      <div ref={containerRef} className="relative w-full overflow-hidden">
        {!hasPaymentData ? (
          <div
            className={`w-full h-[340px] rounded-2xl border border-dashed flex flex-col items-center justify-center text-center px-6 gap-2 ${
              isDark
                ? 'border-slate-800 bg-slate-950/40 text-slate-400'
                : 'border-slate-200 bg-slate-50/70 text-slate-500'
            }`}
          >
            <AlertCircle className="w-8 h-8 text-emerald-500/80" />
            <div className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              No fee payment records yet
            </div>
            <p className="text-xs max-w-md">
              Monthly D3 trend lines and grouped target-vs-actual bars populate automatically from recorded fee receipts.
            </p>
          </div>
        ) : (
        <svg ref={svgRef} className="w-full h-[340px] overflow-visible" />
        )}

        {/* Interactive Floating Hover Tooltip */}
        {hoveredPoint && (
          <div className="absolute top-2 right-4 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 p-3 rounded-2xl shadow-2xl backdrop-blur-md text-xs space-y-1.5 pointer-events-none animate-in fade-in zoom-in-95 duration-100 z-10 min-w-[200px]">
            <div className="flex items-center justify-between border-b pb-1 border-slate-100 dark:border-slate-800">
              <span className="font-extrabold text-slate-900 dark:text-white">
                {hoveredPoint.month}
              </span>
              <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded font-bold ${
                hoveredPoint.rate >= 100
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}>
                {hoveredPoint.rate}% Achieved
              </span>
            </div>

            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Actual Income:
                </span>
                <span className="font-mono font-bold text-emerald-500">
                  ₹{hoveredPoint.actual.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Target Target:
                </span>
                <span className="font-mono font-bold text-amber-500">
                  ₹{hoveredPoint.target.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                <span className="text-slate-400">Variance:</span>
                <span className={`font-mono font-bold ${
                  hoveredPoint.variance >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}>
                  {hoveredPoint.variance >= 0 ? '+' : ''}₹{hoveredPoint.variance.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chart Legend */}
      <div className="flex items-center justify-center gap-6 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold">
        <div className="flex items-center gap-2">
          <span className="w-4 h-1 bg-emerald-500 rounded-full" />
          <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>Actual Income Realized</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-4 h-1 bg-amber-500 rounded-full border-b border-dashed border-amber-500" />
          <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>Monthly Collection Target</span>
        </div>
      </div>
    </div>
  );
};
