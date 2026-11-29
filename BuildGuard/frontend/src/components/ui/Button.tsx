import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  children,
  className = '',
  disabled,
  ...props
}) => {
  const getVariant = () => {
    switch (variant) {
      case 'primary':
        return 'bg-gradient-to-r from-accent-cyan via-accent-blue to-accent-purple text-white shadow-glow-cyan hover:opacity-95';
      case 'secondary':
        return 'bg-bg-card border border-white/10 text-text-primary hover:bg-bg-card-hover hover:border-white/20';
      case 'danger':
        return 'bg-severity-critical/15 border border-severity-critical/30 text-severity-critical hover:bg-severity-critical/25';
      case 'ghost':
        return 'text-text-secondary hover:text-white hover:bg-white/5';
      default:
        return '';
    }
  };

  const getSize = () => {
    switch (size) {
      case 'sm':
        return 'px-3 py-1.5 text-xs';
      case 'lg':
        return 'px-6 py-3 text-sm';
      default:
        return 'px-4 py-2 text-xs font-semibold';
    }
  };

  return (
    <button
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none ${getVariant()} ${getSize()} ${className}`}
      {...props}
    >
      {isLoading && (
        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
      )}
      {children}
    </button>
  );
};

export default Button;

