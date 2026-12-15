import React from 'react';

interface BalajiLogoProps {
  compact?: boolean;
  variant?: 'light' | 'dark';
}

export const BalajiLogo: React.FC<BalajiLogoProps> = ({
  compact = false,
  variant = 'light',
}) => {
  const src =
    variant === 'dark'
      ? '/balaji-group-logo-dark.png'
      : '/balaji-group-logo.png';

  return (
    <div className="select-none">
      <img
        src={src}
        alt="Balaji Group — Protecting People and Places"
        className={`object-contain object-left ${
          compact
            ? 'h-11 w-auto max-w-[200px]'
            : 'h-[64px] w-full max-w-[236px]'
        }`}
      />
    </div>
  );
};
