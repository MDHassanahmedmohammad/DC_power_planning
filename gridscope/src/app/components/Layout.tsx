// src/app/components/Layout.tsx
import { Link, useLocation } from 'react-router-dom';
import { Zap, Upload, Network, Activity, FileText, CheckCircle2 } from 'lucide-react';

const steps = [
    { label: 'Upload', icon: Upload, path: '/' },
    { label: 'Network', icon: Network, path: '/network' },
    { label: 'Simulate', icon: Activity, path: '/simulation' },
    { label: 'Report', icon: FileText, path: '/report' },
];

const FULL_SCREEN_PATHS = ['/', '/network', '/simulation', '/report'];

function cn(...cls: (string | false | undefined)[]) { return cls.filter(Boolean).join(' '); }

export function Layout({ children }: { children: React.ReactNode }) {
    const { pathname } = useLocation();
    const activeIdx = steps.findIndex(s =>
        s.path === '/' ? pathname === '/' : pathname.startsWith(s.path)
    );
    const fullScreen = FULL_SCREEN_PATHS.includes(pathname);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>

            {/* ── Header ────────────────────────────────────────────────────────── */}
            <header style={{
                position: 'relative',
                zIndex: 50,
                background: 'rgba(8,13,24,0.95)',
                backdropFilter: 'blur(16px)',
                borderBottom: '1px solid var(--border)',
                flexShrink: 0,
            }}>
                <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '0 24px', height: 56,
                }}>
                    {/* Logo */}
                    <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
                        <div style={{
                            width: 32, height: 32, borderRadius: 10,
                            background: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                            <Zap size={15} color="white" />
                        </div>
                        <div>
                            <div style={{ fontWeight: 700, fontSize: 14, color: 'white', letterSpacing: '-0.02em' }}>VoltSight</div>
                            <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: -1 }}>DC Capacity Planner</div>
                        </div>
                    </Link>

                    {/* Step nav */}
                    <nav style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        {steps.map((step, i) => {
                            const active = i === activeIdx;
                            const done = i < activeIdx;
                            const Icon = step.icon;
                            return (
                                <Link key={step.path} to={step.path} style={{ textDecoration: 'none' }}>
                                    <div style={{
                                        display: 'flex', alignItems: 'center', gap: 6,
                                        padding: '6px 12px', borderRadius: 8, fontSize: 13, fontWeight: 500,
                                        color: active ? 'var(--accent)' : done ? 'rgba(255,255,255,0.6)' : 'var(--text3)',
                                        background: active ? 'rgba(56,189,248,0.1)' : 'transparent',
                                        border: active ? '1px solid rgba(56,189,248,0.2)' : '1px solid transparent',
                                        transition: 'all 0.15s',
                                        cursor: 'pointer',
                                    }}>
                                        {done
                                            ? <CheckCircle2 size={12} color="var(--green)" />
                                            : <Icon size={12} />}
                                        <span style={{ display: 'block' }}>{step.label}</span>
                                    </div>
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Status */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text3)' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', display: 'inline-block' }} />
                        System Online
                    </div>
                </div>

                {/* Progress bar */}
                <div style={{ height: 2, background: 'var(--border)' }}>
                    <div style={{
                        height: '100%',
                        width: `${((activeIdx + 1) / steps.length) * 100}%`,
                        background: 'linear-gradient(90deg, #0ea5e9, #6366f1)',
                        transition: 'width 0.5s ease',
                    }} />
                </div>
            </header>

            {/* ── Main ─────────────────────────────────────────────────────────── */}
            <main style={{
                flex: 1,
                overflow: fullScreen ? 'hidden' : 'auto',
                padding: fullScreen ? 0 : '32px 24px',
            }}>
                {fullScreen ? children : (
                    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
                        {children}
                    </div>
                )}
            </main>
        </div>
    );
}
