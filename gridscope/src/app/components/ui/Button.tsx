// src/app/components/ui/Button.tsx
import { cn } from '../../lib/utils';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'ghost' | 'outline' | 'danger';
    size?: 'sm' | 'md' | 'lg';
    children: React.ReactNode;
}

export function Button({ variant = 'primary', size = 'md', className, children, ...props }: ButtonProps) {
    return (
        <button
            className={cn(
                'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 disabled:opacity-40',
                size === 'sm' && 'px-3 py-1.5 text-xs',
                size === 'md' && 'px-4 py-2 text-sm',
                size === 'lg' && 'px-6 py-3 text-base',
                variant === 'primary' && 'bg-sky-500 text-white hover:bg-sky-400 shadow-lg shadow-sky-500/20',
                variant === 'ghost' && 'text-white/60 hover:text-white hover:bg-white/6',
                variant === 'outline' && 'border border-white/12 text-white/70 hover:border-white/24 hover:text-white',
                variant === 'danger' && 'bg-red-500/15 border border-red-500/30 text-red-400 hover:bg-red-500/25',
                className
            )}
            {...props}
        >
            {children}
        </button>
    );
}
