// src/app/components/Layout.tsx — V3 Premium layout with glassmorphism header
import { Link, useLocation } from 'react-router-dom';
import { Zap, Upload, Network, Activity, FileText, CheckCircle2, Settings } from 'lucide-react';

const steps = [
    { label: 'Upload', icon: Upload, path: '/', shortcut: '1' },
    { label: 'Network', icon: Network, path: '/network', shortcut: '2' },
    { label: 'Simulate', icon: Activity, path: '/simulation', shortcut: '3' },
    { label: 'Report', icon: FileText, path: '/report', shortcut: '4' },
];

const FULL_SCREEN_PATHS = ['/', '/network', '/simulation', '/report', '/settings'];

export function Layout({ children }: { children: React.ReactNode }) {
    const { pathname } = useLocation();
    const activeIdx = steps.findIndex(s =>
        s.path === '/' ? pathname === '/' : pathname.startsWith(s.path)
    );
    const fullScreen = FULL_SCREEN_PATHS.includes(pathname);

    return (
        <div className="layout-root">

            {/* ── Header ──────────────────────────────────────────── */}
            <header className="layout-header">
                <div className="layout-header-inner">

                    {/* Logo */}
                    <Link to="/" className="layout-logo">
                        <div className="layout-logo-icon">
                            <Zap size={15} color="white" />
                        </div>
                        <div className="layout-logo-text">
                            <span className="layout-logo-name">GridScope</span>
                            <span className="layout-logo-sub">DC Capacity Planner</span>
                        </div>
                    </Link>

                    {/* Step nav */}
                    <nav className="layout-nav">
                        {steps.map((step, i) => {
                            const active = i === activeIdx;
                            const done = i < activeIdx;
                            const Icon = step.icon;

                            return (
                                <Link key={step.path} to={step.path} className="layout-nav-link">
                                    <div className={`layout-step ${active ? 'layout-step--active' : ''} ${done ? 'layout-step--done' : ''}`}>
                                        {done
                                            ? <CheckCircle2 size={12} color="var(--green)" />
                                            : <Icon size={12} />}
                                        <span>{step.label}</span>
                                        <kbd className="layout-shortcut">{step.shortcut}</kbd>
                                    </div>
                                    {/* Active indicator dot */}
                                    {active && <div className="layout-step-dot" />}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Right side */}
                    <div className="layout-header-right">
                        <Link to="/settings" className={`layout-settings-btn ${pathname === '/settings' ? 'layout-settings-btn--active' : ''}`}>
                            <Settings size={14} />
                        </Link>
                        <div className="layout-status">
                            <span className="layout-status-dot" />
                            <span className="layout-status-text">Online</span>
                        </div>
                    </div>
                </div>

                {/* Progress bar */}
                <div className="layout-progress">
                    <div className="layout-progress-fill" style={{
                        width: `${((Math.max(activeIdx, 0) + 1) / steps.length) * 100}%`,
                    }} />
                </div>
            </header>

            {/* ── Main ────────────────────────────────────────────── */}
            <main className="layout-main" style={{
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
