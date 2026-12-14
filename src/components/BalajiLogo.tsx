import React from 'react';

interface BalajiLogoProps {
  compact?: boolean;
}

export const BalajiLogo: React.FC<BalajiLogoProps> = ({ compact = false }) => {
  return (
    <div className="select-none">
      <img
        src="/balaji-group-logo.png"
        alt="Balaji Group — Protecting People and Places"
        className={`w-auto object-contain object-left ${
          compact ? 'h-9 max-w-[180px]' : 'h-12 max-w-[220px]'
        }`}
      />
    </div>
  );
};
