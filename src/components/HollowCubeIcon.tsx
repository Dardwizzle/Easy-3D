import React from 'react';

interface HollowCubeIconProps {
  className?: string;
}

/**
 * Custom 1px-crisp wireframe cube with a circular hole cut out of the center,
 * representing the Hollow / Shell modeling function.
 */
export const HollowCubeIcon: React.FC<HollowCubeIconProps> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Back hidden wireframe ribs */}
    <path d="M8 3v13h13" strokeOpacity="0.4" strokeDasharray="2 2" />
    <path d="M3 21l5-5" strokeOpacity="0.4" strokeDasharray="2 2" />
    {/* Outer 3D wireframe cube */}
    <rect x="3" y="7" width="14" height="14" rx="0.8" />
    <path d="M3 7l5-4h13v13l-4 5" />
    <path d="M17 7l4-4" />
    {/* Center hole cut through the cube */}
    <circle cx="10" cy="14" r="3.4" />
  </svg>
);
