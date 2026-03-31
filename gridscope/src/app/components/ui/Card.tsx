// src/app/components/ui/Card.tsx
import { cn } from '../../lib/utils';

interface CardProps {
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
    hover?: boolean;
}

export function Card({ children, className, onClick, hover }: CardProps) {
    return (
        <div
            onClick={onClick}
            className={cn(
                'rounded-xl border border-white/8 bg-white/4 p-5 backdrop-blur-sm',
                hover && 'cursor-pointer transition-all duration-200 hover:border-white/16 hover:bg-white/6',
                onClick && 'cursor-pointer',
                className
            )}
        >
            {children}
        </div>
    );
}

export function CardHeader({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div className={cn('mb-4', className)}>{children}</div>;
}

export function CardTitle({ children, className }: { children: React.ReactNode; className?: string }) {
    return <h3 className={cn('text-sm font-medium text-white/50 uppercase tracking-wider', className)}>{children}</h3>;
}

export function CardValue({ children, className }: { children: React.ReactNode; className?: string }) {
    return <div className={cn('text-2xl font-bold text-white mt-1', className)}>{children}</div>;
}
