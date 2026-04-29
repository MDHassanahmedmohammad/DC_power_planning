// src/app/pages/NetworkPage.tsx — V3 Production-grade one-line diagram
// Proper tree layout, interactive pan/zoom, animated flow, search, minimap
import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ChevronRight, Eye, ZoomIn, ZoomOut, Search, Maximize2,
    AlertTriangle, Zap, Activity, Shield, Thermometer, TrendingUp,
    X, Filter, Layers
} from 'lucide-react';
import { DcComponent } from '../lib/types';
import {
    getLoadColor, getRiskLevel, getMitigationRecommendation, formatKW,
    calculateVoltageDrop, calculatePathEfficiency, getChildren
} from '../lib/utils';
import { propagatePhaseCurrents, calculatePhaseImbalance, getHotPhaseCurrent } from '../lib/electricalEngine';

interface Props { components: DcComponent[]; }

const TYPE_LABELS: Record<string, string> = { utility: 'UTIL', transformer: 'XFMR', ups: 'UPS', pdu: 'PDU', rpp: 'RPP', rack: 'RACK' };
const TYPE_COLORS: Record<string, string> = { utility: '#0ea5e9', transformer: '#8b5cf6', ups: '#10b981', pdu: '#f59e0b', rpp: '#f97316', rack: '#3b82f6' };
const TYPE_ORDER: Record<string, number> = { utility: 0, transformer: 1, ups: 2, pdu: 3, rpp: 4, rack: 5 };

// ── Layout Constants ──────────────────────────────────────────────────
const NODE_W = 164;
const NODE_H = 64;
const GAP_X = 20;
const GAP_Y = 100;
const LAYER_PADDING = 40;

// ── Tree Layout Algorithm ─────────────────────────────────────────────
interface LayoutNode {
    comp: DcComponent;
    x: number;
    y: number;
    width: number;
    children: LayoutNode[];
    layer: number;
}

function buildLayoutTree(
    components: DcComponent[],
    rootId: string,
    map: Map<string, DcComponent>,
    layer: number = 0,
): LayoutNode | null {
    const comp = map.get(rootId);
    if (!comp) return null;

    const childComps = getChildren(components, rootId)
        .sort((a, b) => (TYPE_ORDER[a.type] ?? 5) - (TYPE_ORDER[b.type] ?? 5));

    const children: LayoutNode[] = [];
    for (const child of childComps) {
        const childNode = buildLayoutTree(components, child.id, map, layer + 1);
        if (childNode) children.push(childNode);
    }

    // Width = sum of children widths, or own width
    const childrenWidth = children.length > 0
        ? children.reduce((sum, c) => sum + c.width, 0) + (children.length - 1) * GAP_X
        : NODE_W;

    const nodeWidth = Math.max(NODE_W, childrenWidth);

    return {
        comp,
        x: 0,
        y: layer * (NODE_H + GAP_Y),
        width: nodeWidth,
        children,
        layer,
    };
}

function positionTree(node: LayoutNode, startX: number): void {
    if (node.children.length === 0) {
        node.x = startX + (node.width - NODE_W) / 2;
        return;
    }

    // Position children
    let offset = startX;
    for (const child of node.children) {
        positionTree(child, offset);
        offset += child.width + GAP_X;
    }

    // Center parent above children
    const firstChild = node.children[0];
    const lastChild = node.children[node.children.length - 1];
    node.x = (firstChild.x + lastChild.x + NODE_W) / 2 - NODE_W / 2;
}

function flattenTree(node: LayoutNode): LayoutNode[] {
    const result: LayoutNode[] = [node];
    for (const child of node.children) {
        result.push(...flattenTree(child));
    }
    return result;
}

export default function NetworkPage({ components }: Props) {
    const nav = useNavigate();
    const [selected, setSelected] = useState<DcComponent | null>(null);
    const [zoom, setZoom] = useState(80);
    const [panX, setPanX] = useState(LAYER_PADDING);
    const [panY, setPanY] = useState(LAYER_PADDING);
    const [searchQuery, setSearchQuery] = useState('');
    const [typeFilter, setTypeFilter] = useState<string | null>(null);
    const [isPanning, setIsPanning] = useState(false);
    const panStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
    const canvasRef = useRef<HTMLDivElement>(null);

    // Propagate phase currents
    const enriched = useMemo(() => propagatePhaseCurrents(components), [components]);
    const map = useMemo(() => new Map(enriched.map(c => [c.id, c])), [enriched]);
    const roots = useMemo(() => enriched.filter(c => !c.parentId), [enriched]);

    // Build layout tree
    const layoutData = useMemo(() => {
        if (roots.length === 0) return { nodes: [] as LayoutNode[], totalWidth: 0, totalHeight: 0 };

        const trees: LayoutNode[] = [];
        let offset = 0;
        for (const root of roots) {
            const tree = buildLayoutTree(enriched, root.id, map);
            if (tree) {
                positionTree(tree, offset);
                trees.push(tree);
                offset += tree.width + GAP_X * 3;
            }
        }

        const allNodes = trees.flatMap(t => flattenTree(t));
        const maxX = Math.max(...allNodes.map(n => n.x + NODE_W), 0);
        const maxY = Math.max(...allNodes.map(n => n.y + NODE_H), 0);

        return { nodes: allNodes, totalWidth: maxX + LAYER_PADDING * 2, totalHeight: maxY + LAYER_PADDING * 2 };
    }, [enriched, map, roots]);

    // Stats
    const stats = useMemo(() => {
        const crit = enriched.filter(c => c.utilizationPct >= 90).length;
        const warn = enriched.filter(c => c.utilizationPct >= 70 && c.utilizationPct < 90).length;
        const ok = enriched.filter(c => c.utilizationPct < 70).length;
        const imb = enriched.filter(c => (c.phaseImbalancePct ?? 0) >= 10).length;
        return { crit, warn, ok, imb, total: enriched.length };
    }, [enriched]);

    // Search filter
    const filteredIds = useMemo(() => {
        if (!searchQuery && !typeFilter) return null; // null = show all
        return new Set(
            enriched
                .filter(c => {
                    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.id.toLowerCase().includes(searchQuery.toLowerCase());
                    const matchType = !typeFilter || c.type === typeFilter;
                    return matchSearch && matchType;
                })
                .map(c => c.id)
        );
    }, [enriched, searchQuery, typeFilter]);

    // Inspector
    const inspector = useMemo(() => {
        if (!selected) return null;
        const s = map.get(selected.id) ?? selected;
        const vd = calculateVoltageDrop(s.id, enriched);
        const pe = calculatePathEfficiency(s.id, enriched);
        const risk = getRiskLevel(s.utilizationPct);
        const rec = getMitigationRecommendation(s);
        const hot = s.phaseCurrents ? getHotPhaseCurrent(s.phaseCurrents) : null;
        const children = getChildren(enriched, s.id);
        return { s, vd, pe, risk, rec, hot, children };
    }, [selected, map, enriched]);

    // Pan handlers
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        if (e.button !== 0) return;
        setIsPanning(true);
        panStart.current = { x: e.clientX, y: e.clientY, panX, panY };
    }, [panX, panY]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        if (!isPanning) return;
        const dx = e.clientX - panStart.current.x;
        const dy = e.clientY - panStart.current.y;
        setPanX(panStart.current.panX + dx);
        setPanY(panStart.current.panY + dy);
    }, [isPanning]);

    const handleMouseUp = useCallback(() => setIsPanning(false), []);

    // Zoom with wheel
    const handleWheel = useCallback((e: React.WheelEvent) => {
        e.preventDefault();
        setZoom(z => Math.max(30, Math.min(200, z - e.deltaY * 0.1)));
    }, []);

    // Fit to view
    const fitToView = useCallback(() => {
        if (!canvasRef.current) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const scaleX = (rect.width - 80) / layoutData.totalWidth;
        const scaleY = (rect.height - 80) / layoutData.totalHeight;
        const scale = Math.min(scaleX, scaleY, 1.5) * 100;
        setZoom(Math.round(scale));
        setPanX(LAYER_PADDING);
        setPanY(LAYER_PADDING);
    }, [layoutData]);

    // Reset on first load
    useEffect(() => { fitToView(); }, []);

    return (
        <div className="nw-page">
            {/* ── LEFT: Diagram Canvas ──────────────────────────────── */}
            <div className="nw-left">
                {/* Toolbar */}
                <div className="nw-toolbar">
                    <div className="nw-toolbar-left">
                        <h2 className="nw-diagram-title">
                            <Zap size={14} className="nw-title-icon" />
                            One-Line Diagram
                        </h2>
                        <div className="nw-stats">
                            <span className="nw-stat nw-stat--crit">
                                <span className="nw-stat-dot" style={{ background: '#ef4444' }} />
                                {stats.crit}
                            </span>
                            <span className="nw-stat nw-stat--warn">
                                <span className="nw-stat-dot" style={{ background: '#f59e0b' }} />
                                {stats.warn}
                            </span>
                            <span className="nw-stat nw-stat--ok">
                                <span className="nw-stat-dot" style={{ background: '#22c55e' }} />
                                {stats.ok}
                            </span>
                            {stats.imb > 0 && (
                                <span className="nw-stat nw-stat--imb">
                                    <AlertTriangle size={10} /> {stats.imb}
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="nw-toolbar-right">
                        <div className="nw-search-box">
                            <Search size={12} />
                            <input
                                type="text"
                                placeholder="Search components…"
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                className="nw-search-input"
                            />
                            {searchQuery && (
                                <button className="nw-search-clear" onClick={() => setSearchQuery('')}>
                                    <X size={10} />
                                </button>
                            )}
                        </div>
                        <div className="nw-type-filters">
                            {['utility', 'transformer', 'ups', 'pdu', 'rpp', 'rack'].map(t => (
                                <button
                                    key={t}
                                    className={`nw-type-pill ${typeFilter === t ? 'nw-type-pill--on' : ''}`}
                                    onClick={() => setTypeFilter(typeFilter === t ? null : t)}
                                    style={typeFilter === t ? { background: TYPE_COLORS[t] + '25', borderColor: TYPE_COLORS[t] + '60', color: TYPE_COLORS[t] } : {}}
                                >
                                    {TYPE_LABELS[t]}
                                </button>
                            ))}
                        </div>
                        <div className="nw-zoom-controls">
                            <button className="nw-zoom-btn" onClick={() => setZoom(z => Math.max(30, z - 10))}>
                                <ZoomOut size={12} />
                            </button>
                            <span className="nw-zoom-pct">{zoom}%</span>
                            <button className="nw-zoom-btn" onClick={() => setZoom(z => Math.min(200, z + 10))}>
                                <ZoomIn size={12} />
                            </button>
                            <button className="nw-zoom-btn" onClick={fitToView} title="Fit to view">
                                <Maximize2 size={12} />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Canvas */}
                <div
                    ref={canvasRef}
                    className="nw-canvas"
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                    onWheel={handleWheel}
                    style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
                >
                    <div
                        className="nw-canvas-inner"
                        style={{
                            transform: `translate(${panX}px, ${panY}px) scale(${zoom / 100})`,
                            transformOrigin: '0 0',
                            width: layoutData.totalWidth,
                            height: layoutData.totalHeight,
                        }}
                    >
                        {/* Connection lines */}
                        <svg
                            className="nw-lines-svg"
                            width={layoutData.totalWidth}
                            height={layoutData.totalHeight}
                            style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}
                        >
                            <defs>
                                <linearGradient id="flow-gradient" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="rgba(56,189,248,0.4)" />
                                    <stop offset="100%" stopColor="rgba(56,189,248,0.08)" />
                                </linearGradient>
                            </defs>
                            {layoutData.nodes.map(node =>
                                node.children.map(child => {
                                    const x1 = node.x + NODE_W / 2;
                                    const y1 = node.y + NODE_H;
                                    const x2 = child.x + NODE_W / 2;
                                    const y2 = child.y;
                                    const midY = (y1 + y2) / 2;
                                    const childUtil = child.comp.utilizationPct;
                                    const lineColor = childUtil >= 90 ? 'rgba(239,68,68,0.5)' :
                                        childUtil >= 70 ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.08)';

                                    return (
                                        <g key={`${node.comp.id}-${child.comp.id}`}>
                                            <path
                                                d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                                                fill="none"
                                                stroke={lineColor}
                                                strokeWidth={1.5}
                                            />
                                            {/* Animated flow dot */}
                                            <circle r={2} fill="#38bdf8" opacity={0.6}>
                                                <animateMotion
                                                    dur={`${2 + Math.random()}s`}
                                                    repeatCount="indefinite"
                                                    path={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                                                />
                                            </circle>
                                        </g>
                                    );
                                })
                            )}
                        </svg>

                        {/* Nodes */}
                        {layoutData.nodes.map(node => {
                            const c = node.comp;
                            const isSelected = c.id === selected?.id;
                            const isFiltered = filteredIds && !filteredIds.has(c.id);
                            const utilColor = getLoadColor(c.utilizationPct);
                            const typeColor = TYPE_COLORS[c.type] ?? '#888';
                            const utilPct = Math.min(c.utilizationPct, 100);

                            return (
                                <div
                                    key={c.id}
                                    className={`nw-node ${isSelected ? 'nw-node--selected' : ''} ${isFiltered ? 'nw-node--dimmed' : ''} ${c.utilizationPct >= 90 ? 'nw-node--critical' : ''}`}
                                    style={{
                                        left: node.x,
                                        top: node.y,
                                        width: NODE_W,
                                        height: NODE_H,
                                    }}
                                    onClick={(e) => { e.stopPropagation(); setSelected(c); }}
                                >
                                    {/* Utilization ring */}
                                    <svg className="nw-node-ring" width={28} height={28} viewBox="0 0 28 28">
                                        <circle cx={14} cy={14} r={12} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={2.5} />
                                        <circle
                                            cx={14} cy={14} r={12} fill="none" stroke={utilColor} strokeWidth={2.5}
                                            strokeDasharray={`${utilPct * 0.754} ${75.4 - utilPct * 0.754}`}
                                            strokeDashoffset={18.85}
                                            strokeLinecap="round"
                                            style={{ transition: 'stroke-dasharray 0.5s ease' }}
                                        />
                                        <text x={14} y={15.5} textAnchor="middle" fontSize={7} fontWeight={700} fill={utilColor}>
                                            {c.utilizationPct.toFixed(0)}
                                        </text>
                                    </svg>

                                    {/* Content */}
                                    <div className="nw-node-body">
                                        <div className="nw-node-header">
                                            <span className="nw-node-badge" style={{ background: typeColor }}>
                                                {TYPE_LABELS[c.type]}
                                            </span>
                                            {c.phaseImbalancePct !== undefined && c.phaseImbalancePct >= 10 && (
                                                <span className="nw-node-imb-dot" title="Phase imbalance" />
                                            )}
                                        </div>
                                        <span className="nw-node-name">
                                            {c.name.length > 16 ? c.name.slice(0, 16) + '…' : c.name}
                                        </span>
                                        <span className="nw-node-load">{formatKW(c.currentLoadKW)}</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Legend */}
                <div className="nw-legend">
                    <span className="nw-legend-label">
                        <Layers size={11} /> {stats.total} components
                    </span>
                    <div className="nw-legend-items">
                        <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#22c55e' }} /> &lt; 70%</span>
                        <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#f59e0b' }} /> 70–90%</span>
                        <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#ef4444' }} /> ≥ 90%</span>
                        <span className="nw-legend-item"><span className="nw-legend-dot nw-legend-dot--imb" /> Imbalance</span>
                    </div>
                </div>
            </div>

            {/* ── RIGHT: Inspector ──────────────────────────────────── */}
            <div className="nw-right">
                <div className="nw-inspector-top">
                    <Search size={13} className="nw-search-icon" />
                    <span className="nw-inspector-title">COMPONENT INSPECTOR</span>
                </div>

                {!inspector ? (
                    <div className="nw-empty">
                        <div className="nw-empty-ring">
                            <Zap size={24} />
                        </div>
                        <p className="nw-empty-title">Select a component</p>
                        <p className="nw-empty-sub">Click any node in the one-line diagram to inspect its electrical parameters, phase currents, and constraints</p>
                    </div>
                ) : (
                    <div className="nw-inspector-body">
                        {/* Header */}
                        <div className="nw-comp-header">
                            <span className="nw-comp-type-badge" style={{ background: TYPE_COLORS[inspector.s.type] }}>
                                {TYPE_LABELS[inspector.s.type]}
                            </span>
                            <div className="nw-comp-info">
                                <h3 className="nw-comp-name">{inspector.s.name}</h3>
                                <p className="nw-comp-loc">{inspector.s.location}</p>
                            </div>
                            <span className="nw-comp-risk-tag" style={{
                                background: getLoadColor(inspector.s.utilizationPct) + '18',
                                color: getLoadColor(inspector.s.utilizationPct),
                                borderColor: getLoadColor(inspector.s.utilizationPct) + '30',
                            }}>{inspector.risk}</span>
                        </div>

                        {/* Utilization gauge */}
                        <div className="nw-util-card">
                            <div className="nw-util-top">
                                <p className="nw-util-label">Utilization</p>
                                <p className="nw-util-big" style={{ color: getLoadColor(inspector.s.utilizationPct) }}>
                                    {inspector.s.utilizationPct.toFixed(1)}%
                                </p>
                            </div>
                            <div className="nw-util-track">
                                <div className="nw-util-fill" style={{
                                    width: `${Math.min(inspector.s.utilizationPct, 100)}%`,
                                    background: `linear-gradient(90deg, ${getLoadColor(inspector.s.utilizationPct)}80, ${getLoadColor(inspector.s.utilizationPct)})`,
                                }} />
                            </div>
                            <p className="nw-util-range">{formatKW(inspector.s.currentLoadKW)} / {formatKW(inspector.s.ratedCapacityKW)}</p>
                        </div>

                        {/* Electrical params */}
                        <div className="nw-params">
                            <div className="nw-param"><Zap size={12} /><span>Rated</span><strong>{formatKW(inspector.s.ratedCapacityKW)}</strong></div>
                            <div className="nw-param"><Activity size={12} /><span>Load</span><strong>{formatKW(inspector.s.currentLoadKW)}</strong></div>
                            <div className="nw-param"><Shield size={12} /><span>Breaker</span><strong>{inspector.s.breakerRatingA}A</strong></div>
                            <div className="nw-param"><Zap size={12} /><span>Voltage</span><strong>{inspector.s.voltageV}V / {inspector.s.phases}Φ</strong></div>
                            <div className="nw-param"><Thermometer size={12} /><span>PF</span><strong>{(inspector.s.powerFactor ?? 0.95).toFixed(2)}</strong></div>
                            <div className="nw-param"><Activity size={12} /><span>Source</span><strong>{inspector.s.preferredSource ?? '—'}-Side</strong></div>
                        </div>

                        {/* Per-Phase Currents */}
                        {inspector.s.phaseCurrents && (
                            <div className="nw-phase-card">
                                <div className="nw-phase-header">
                                    <Activity size={12} />
                                    <span>Per-Phase Currents</span>
                                    {inspector.s.phaseImbalancePct !== undefined && inspector.s.phaseImbalancePct > 0 && (
                                        <span className="nw-phase-imb-badge" style={{
                                            background: inspector.s.phaseImbalancePct >= 20 ? 'rgba(239,68,68,0.15)' :
                                                inspector.s.phaseImbalancePct >= 10 ? 'rgba(245,158,11,0.15)' : 'rgba(34,197,94,0.15)',
                                            color: inspector.s.phaseImbalancePct >= 20 ? '#ef4444' :
                                                inspector.s.phaseImbalancePct >= 10 ? '#f59e0b' : '#22c55e',
                                        }}>
                                            {inspector.s.phaseImbalancePct.toFixed(1)}% imb.
                                        </span>
                                    )}
                                </div>
                                <div className="nw-phase-bars">
                                    {(['a', 'b', 'c'] as const).map(phase => {
                                        const val = inspector.s.phaseCurrents![phase];
                                        const max = Math.max(inspector.s.phaseCurrents!.a, inspector.s.phaseCurrents!.b, inspector.s.phaseCurrents!.c, 1);
                                        const isHot = inspector.hot?.phase === phase.toUpperCase();
                                        return (
                                            <div key={phase} className="nw-phase-row">
                                                <span className={`nw-phase-label ${isHot ? 'nw-phase--hot' : ''}`}>
                                                    {phase.toUpperCase()} {isHot && '★'}
                                                </span>
                                                <div className="nw-phase-track">
                                                    <div className="nw-phase-fill" style={{
                                                        width: `${(val / max) * 100}%`,
                                                        background: isHot ? '#ef4444' : '#38bdf8',
                                                    }} />
                                                </div>
                                                <span className="nw-phase-val">{val.toFixed(1)}A</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Voltage Drop */}
                        {inspector.vd && inspector.vd.path.length > 0 && (
                            <div className={`nw-vdrop-card ${!inspector.vd.compliant ? 'nw-vdrop--fail' : ''}`}>
                                <div className="nw-vdrop-header">
                                    <Zap size={12} /> Voltage Drop
                                    <span className={`nw-vdrop-badge ${!inspector.vd.compliant ? 'nw-vdrop-badge--fail' : ''}`}>
                                        {inspector.vd.compliant ? 'COMPLIANT' : 'EXCEEDS 5%'}
                                    </span>
                                </div>
                                <div className="nw-vdrop-summary">
                                    <div><span className="nw-vdrop-label">Total Drop</span><span className="nw-vdrop-val" style={{ color: inspector.vd.compliant ? '#22c55e' : '#ef4444' }}>{inspector.vd.totalDropPct.toFixed(2)}%</span></div>
                                    <div><span className="nw-vdrop-label">V at Load</span><span className="nw-vdrop-val">{inspector.vd.voltageAtLoad.toFixed(1)}V</span></div>
                                </div>
                            </div>
                        )}

                        {/* Path Efficiency */}
                        {inspector.pe && (
                            <div className="nw-efficiency-card">
                                <div className="nw-efficiency-header">
                                    <TrendingUp size={12} /> Path Efficiency
                                    <span className="nw-efficiency-val">{(inspector.pe.efficiency * 100).toFixed(1)}%</span>
                                </div>
                                <div className="nw-efficiency-chain">
                                    {inspector.pe.losses.map((l, i) => (
                                        <span key={i} className="nw-efficiency-item">
                                            {i > 0 && ' → '}{l.name.split(' ')[0]}({(l.eff * 100).toFixed(1)}%)
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Children summary */}
                        {inspector.children.length > 0 && (
                            <div className="nw-children-card">
                                <p className="nw-children-label">
                                    Downstream ({inspector.children.length})
                                </p>
                                <div className="nw-children-list">
                                    {inspector.children.slice(0, 6).map(ch => (
                                        <button
                                            key={ch.id}
                                            className="nw-child-item"
                                            onClick={() => setSelected(ch)}
                                        >
                                            <span className="nw-child-badge" style={{ background: TYPE_COLORS[ch.type] }}>
                                                {TYPE_LABELS[ch.type]}
                                            </span>
                                            <span className="nw-child-name">{ch.name}</span>
                                            <span className="nw-child-util" style={{ color: getLoadColor(ch.utilizationPct) }}>
                                                {ch.utilizationPct.toFixed(0)}%
                                            </span>
                                        </button>
                                    ))}
                                    {inspector.children.length > 6 && (
                                        <span className="nw-children-more">+{inspector.children.length - 6} more</span>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Recommendation */}
                        <div className="nw-rec-card">
                            <p className="nw-rec-label">Mitigation</p>
                            <p className="nw-rec-text">{inspector.rec}</p>
                        </div>
                    </div>
                )}

                <button className="nw-cta" onClick={() => nav('/simulation')}>
                    <span>Run Simulation</span>
                    <ChevronRight size={15} />
                </button>
            </div>
        </div>
    );
}
