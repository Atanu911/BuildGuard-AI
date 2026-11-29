import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'cyan' | 'blue' | 'purple' | 'none';
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({ glow = 'none', className = '', children, ...props }) => {
  const getGlow = () => {
    switch (glow) {
      case 'cyan':
        return 'hover:border-accent-cyan/30 hover:shadow-glow-cyan';
      case 'blue':
        return 'hover:border-accent-blue/30 hover:shadow-glow-blue';
      case 'purple':
        return 'hover:border-accent-purple/30 hover:shadow-glow-purple';
      default:
        return 'hover:border-white/10';
    }
  };

  return (
    <div
      className={`bg-bg-card/75 backdrop-blur-xl border border-white/5 rounded-2xl p-5 transition-all duration-300 shadow-glass ${getGlow()} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export default Card;

