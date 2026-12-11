import React from 'react';

interface IconProps {
  className?: string;
}

const baseProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.65,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

/** Isometric cube with highlighted front face & outward push/pull arrow */
export const DirectEditIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <polygon points="3.5,8 10.5,4.2 17.5,8 10.5,11.8" fill="currentColor" fillOpacity="0.14" />
    <polygon points="3.5,8 10.5,11.8 10.5,19.5 3.5,15.7" fill="currentColor" fillOpacity="0.06" />
    <polygon points="10.5,11.8 17.5,8 17.5,15.7 10.5,19.5" fill="currentColor" fillOpacity="0.28" />
    <path d="M14.5 13.8h7" strokeWidth="1.9" />
    <path d="M18.8 11.2l2.7 2.6-2.7 2.6" strokeWidth="1.9" />
  </svg>
);

/** Classic 4-way 3D Move arrows */
export const Move3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3v18M3 12h18" />
    <path d="M9.5 5.5L12 3l2.5 2.5" />
    <path d="M9.5 18.5L12 21l2.5-2.5" />
    <path d="M5.5 9.5L3 12l2.5 2.5" />
    <path d="M18.5 9.5L21 12l-2.5 2.5" />
    <circle cx="12" cy="12" r="2.1" fill="currentColor" fillOpacity="0.3" />
  </svg>
);

/** 3D cube encircled by a sweeping rotation arrow */
export const Rotate3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <polygon points="12,5.5 16.8,8.1 12,10.7 7.2,8.1" fill="currentColor" fillOpacity="0.16" />
    <path d="M7.2 8.1v5.6L12 16.3l4.8-2.6V8.1" />
    <path d="M12 10.7v5.6" />
    <path d="M4.2 14.2c-1.5 1-2.2 2.2-1.8 3.3.7 1.8 4.9 3 9.6 3s8.9-1.2 9.6-3c.4-1.1-.4-2.3-2-3.3" />
    <path d="M15.8 17.8l2.7 2-2.2 2.3" />
  </svg>
);

/** Small inner cube expanding diagonally into a larger outer wireframe cube */
export const Resize3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Expanded outer bounding frame */}
    <rect x="3" y="3" width="18" height="18" rx="1.6" strokeDasharray="2.6 2.2" strokeOpacity="0.65" />
    {/* Smaller anchored corner cube */}
    <rect x="4.2" y="12.2" width="7.6" height="7.6" rx="0.8" fill="currentColor" fillOpacity="0.22" />
    {/* Diagonal expansion arrow */}
    <path d="M12.6 11.4l6.2-6.2" strokeWidth="1.85" />
    <path d="M14.4 5.2h4.4v4.4" strokeWidth="1.85" />
  </svg>
);

/** Isometric 3D Cube primitive */
export const Cube3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <polygon points="12,3 20.2,7.5 12,12 3.8,7.5" fill="currentColor" fillOpacity="0.12" />
    <polygon points="3.8,7.5 12,12 12,21 3.8,16.5" fill="currentColor" fillOpacity="0.06" />
    <polygon points="12,12 20.2,7.5 20.2,16.5 12,21" fill="currentColor" fillOpacity="0.26" />
  </svg>
);

/** Shaded 3D Sphere primitive with meridian lines */
export const Sphere3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="12" cy="12" r="8.8" fill="currentColor" fillOpacity="0.14" />
    <ellipse cx="12" cy="12" rx="8.8" ry="3.4" strokeOpacity="0.55" />
    <ellipse cx="12" cy="12" rx="3.8" ry="8.8" strokeOpacity="0.55" />
    <path d="M8 7.5a5 5 0 0 1 3-1.6" strokeWidth="2" strokeOpacity="0.8" />
  </svg>
);

/** Upright 3D Cylinder primitive */
export const Cylinder3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <ellipse cx="12" cy="6.2" rx="6.8" ry="2.9" fill="currentColor" fillOpacity="0.18" />
    <path d="M5.2 6.2v11.4c0 1.6 3.04 2.9 6.8 2.9s6.8-1.3 6.8-2.9V6.2" fill="currentColor" fillOpacity="0.08" />
    <path d="M12 9.1v11.4" strokeOpacity="0.25" />
    <ellipse cx="12" cy="6.2" rx="6.8" ry="2.9" />
  </svg>
);

/** Upright 3D Cone primitive */
export const Cone3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3.2L4.6 17.6c0 1.65 3.31 3 7.4 3s7.4-1.35 7.4-3L12 3.2z" fill="currentColor" fillOpacity="0.14" />
    <path d="M12 3.2l7.4 14.4c0 1.65-3.31 3-7.4 3V3.2z" fill="currentColor" fillOpacity="0.14" stroke="none" />
    <path d="M12 3.2L4.6 17.6c0 1.65 3.31 3 7.4 3s7.4-1.35 7.4-3L12 3.2z" />
    <path d="M5.6 16.4c1.4-1.1 3.7-1.8 6.4-1.8s5 .7 6.4 1.8" strokeOpacity="0.4" strokeDasharray="2 2" />
  </svg>
);

/** Additional 3D shapes (pyramid + torus + plus sign) */
export const MoreShapes3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Small 3D pyramid */}
    <polygon points="8.5,5.5 3.2,17.5 11.5,19.2" fill="currentColor" fillOpacity="0.12" />
    <polygon points="8.5,5.5 11.5,19.2 14.6,15.8" fill="currentColor" fillOpacity="0.28" />
    {/* Bold plus badge */}
    <path d="M17.5 5v6M14.5 8h6" strokeWidth="2.1" />
  </svg>
);

/** 3D Builder Subtract: solid cube with a dashed cube carving a bite out of its corner */
export const Subtract3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Base L-shaped carved block */}
    <path
      d="M3.5 9.5h7v4h4v7h-11z"
      fill="currentColor"
      fillOpacity="0.22"
    />
    <path d="M3.5 9.5L7 6.5h3.5" />
    <path d="M14.5 20.5l3.5-3v-4" />
    {/* Dashed cutter cube biting upper-right */}
    <rect
      x="10.5"
      y="3.5"
      width="10"
      height="10"
      rx="1"
      strokeDasharray="2.3 2"
      strokeOpacity="0.85"
    />
  </svg>
);

/** 3D Builder Combine / Merge: two overlapping blocks fused seamlessly into one solid shape */
export const Combine3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <path
      d="M4 9.5h5.5V4h10.5v10.5h-5.5V20H4V9.5z"
      fill="currentColor"
      fillOpacity="0.22"
    />
    {/* Subtle 3D bevel crease lines */}
    <path d="M9.5 9.5l2.5-2.5M14.5 14.5l2.5-2.5" strokeOpacity="0.45" />
  </svg>
);

/** 3D Builder Intersect: two dashed blocks with ONLY the shared overlap solidly filled */
export const Intersect3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <rect x="3.5" y="9" width="11.5" height="11.5" rx="1" strokeDasharray="2.3 2" strokeOpacity="0.55" />
    <rect x="9" y="3.5" width="11.5" height="11.5" rx="1" strokeDasharray="2.3 2" strokeOpacity="0.55" />
    <rect x="9" y="9" width="6" height="6" rx="0.6" fill="currentColor" fillOpacity="0.38" strokeWidth="1.9" />
  </svg>
);

/** 3D Builder Split: 3D cube sliced cleanly apart by a cutting plane */
export const Split3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Top separated half */}
    <polygon points="12,3 19.2,6.6 12,10.2 4.8,6.6" fill="currentColor" fillOpacity="0.16" />
    <path d="M4.8 6.6v3.1L12 13.3l7.2-3.6V6.6" />
    {/* Bold horizontal slicing plane */}
    <path d="M2.2 13.4l19.6 0" strokeDasharray="3 2" strokeWidth="1.8" />
    {/* Bottom separated half */}
    <path d="M4.8 15.8v2.2L12 21.5l7.2-3.5v-2.2L12 19.3l-7.2-3.5z" fill="currentColor" fillOpacity="0.22" />
  </svg>
);

/** 3D Builder Emboss: chunky extruded 3D block letter "T" rising off a 3D surface plate */
export const Emboss3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* 3D base surface slab */}
    <path
      d="M2.5 18.8l3.6-2.6h15.4l-3.6 2.6z"
      fill="currentColor"
      fillOpacity="0.12"
      strokeOpacity="0.7"
    />
    <path
      d="M2.5 18.8v2h15.4l3.6-2.6v-2"
      fill="currentColor"
      fillOpacity="0.18"
      strokeOpacity="0.7"
    />
    {/* 3D extruded top roof of letter T */}
    <polygon
      points="4.8,5.2 7.6,3 18.6,3 15.8,5.2"
      fill="currentColor"
      fillOpacity="0.14"
    />
    {/* 3D extruded right side of top bar */}
    <polygon
      points="15.8,5.2 18.6,3 18.6,6.4 15.8,8.6"
      fill="currentColor"
      fillOpacity="0.42"
    />
    {/* 3D extruded right side of vertical stem */}
    <polygon
      points="12,8.6 14.8,6.4 14.8,14.8 12,17"
      fill="currentColor"
      fillOpacity="0.42"
    />
    {/* Bold front face of raised 3D letter T */}
    <polygon
      points="4.8,5.2 15.8,5.2 15.8,8.6 12,8.6 12,17 8.6,17 8.6,8.6 4.8,8.6"
      fill="currentColor"
      fillOpacity="0.26"
      strokeWidth="1.75"
    />
  </svg>
);

/** 3D Builder Fillet / Round Corner: dashed sharp 90° corner vs smooth bold rounded arc */
export const Fillet3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Original sharp 90-degree corner (dashed) */}
    <path d="M4.5 5h14.5v14.5" strokeDasharray="2.5 2.2" strokeOpacity="0.45" />
    {/* New smoothly filleted rounded edge */}
    <path d="M4.5 5h5.5a9 9 0 0 1 9 9v5.5" strokeWidth="2.2" />
    {/* Subtle shaded bevel fill inside the rounded shoulder */}
    <path d="M4.5 19.5V5h5.5a9 9 0 0 1 9 9v5.5H4.5z" fill="currentColor" fillOpacity="0.14" stroke="none" />
    {/* Radius arc guide */}
    <path d="M10.5 13.5l5.4-5.4" strokeOpacity="0.65" strokeWidth="1.4" />
    <circle cx="10.5" cy="13.5" r="1.4" fill="currentColor" />
  </svg>
);

/** 3D Builder Settle: 3D cube dropping straight onto a flat build plate line */
export const Settle3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Cube settling down */}
    <polygon points="12,3.2 17.6,6.1 12,9 6.4,6.1" fill="currentColor" fillOpacity="0.16" />
    <path d="M6.4 6.1v5.5L12 14.5l5.6-2.9V6.1" fill="currentColor" fillOpacity="0.12" />
    <path d="M12 9v5.5" />
    {/* Downward drop arrow */}
    <path d="M12 14.8v4.2" strokeWidth="1.8" />
    <path d="M9.6 16.9L12 19.3l2.4-2.4" strokeWidth="1.8" />
    {/* Flat build plate surface */}
    <path d="M3 21h18" strokeWidth="2.1" />
  </svg>
);

/** 3D Builder Mirror & Align: twin mirrored triangles across a central symmetry axis */
export const MirrorAlign3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3v18" strokeDasharray="2.5 2.2" strokeOpacity="0.7" />
    <polygon points="9.2,6.2 3.2,17.8 9.2,17.8" fill="currentColor" fillOpacity="0.28" />
    <polygon points="14.8,6.2 20.8,17.8 14.8,17.8" fill="currentColor" fillOpacity="0.08" />
  </svg>
);

/** 3D Builder Measure: diagonal ruler with crisp tick marks */
export const Measure3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <path
      d="M16.2 3.3l4.5 4.5L7.8 20.7l-4.5-4.5L16.2 3.3z"
      fill="currentColor"
      fillOpacity="0.16"
    />
    <path d="M13.5 6l2.1 2.1M10.5 9l1.6 1.6M7.5 12l2.1 2.1M4.8 14.7l1.6 1.6" />
  </svg>
);

/** 3D Builder Repair: 3D mesh block with a clean repair wrench */
export const Repair3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    {/* Wireframe cube being repaired */}
    <path d="M3.5 8.5L10.5 4.5l7 4v3.2" strokeOpacity="0.55" />
    <path d="M3.5 8.5v8.2l7 4 2.2-1.2" strokeOpacity="0.55" />
    <path d="M3.5 8.5l7 4v8.2" strokeOpacity="0.35" />
    {/* Crisp repair wrench foreground */}
    <path
      d="M20.4 13.6a3.4 3.4 0 0 1-4.5 3.2l-3.4 3.4a1.2 1.2 0 1 1-1.7-1.7l3.4-3.4a3.4 3.4 0 0 1 4.6-4.5l-1.9 1.9 1.5 1.5 2-2z"
      fill="currentColor"
      fillOpacity="0.28"
    />
  </svg>
);

/** Perspective 3D Build Plate Grid */
export const BuildGrid3DIcon: React.FC<IconProps> = ({ className = 'w-[22px] h-[22px]' }) => (
  <svg {...baseProps} className={className}>
    <polygon points="5.2,6.5 18.8,6.5 21.5,18.5 2.5,18.5" fill="currentColor" fillOpacity="0.12" />
    <path d="M9.6 6.5L8.2 18.5M14.4 6.5l1.4 12M4.3 10.5h15.4M3.4 14.5h17.2" strokeOpacity="0.7" />
  </svg>
);
