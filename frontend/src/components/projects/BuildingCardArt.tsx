import React from 'react';

export type BuildingVisualKind =
  | 'itc'
  | 'skyline'
  | 'kairo'
  | 'commercial'
  | 'diagrid_curved'
  | 'twin_towers'
  | 'cantilever'
  | 'burj_spire'
  | 'lattice_tower'
  | 'tri_skypark'
  | 'shard_pyramid'
  | 'dome_monument';

export interface BuildingVisualMeta {
  kind: BuildingVisualKind;
  imageUrl: string;
  heightBadge: string;
  matchedRealBuilding?: boolean;
  realTitle?: string | null;
}

export function getBuildingVisualMeta(proj: {
  id?: number;
  name?: string;
  building_type?: string;
  num_floors?: number;
  card_image_url?: string | null;
  architecture_meta?: {
    archetype?: string;
    matched_real_building?: boolean;
    real_title?: string | null;
  } | null;
}): BuildingVisualMeta {
  const name = (proj.name || '').toLowerCase();
  const btype = (proj.building_type || '').toLowerCase();
  const meta = proj.architecture_meta;
  const archetype = meta?.archetype as BuildingVisualKind | undefined;

  if (proj.card_image_url && archetype) {
    return {
      kind: archetype,
      imageUrl: proj.card_image_url,
      heightBadge: `${proj.num_floors || 15} Floors`,
      matchedRealBuilding: Boolean(meta?.matched_real_building),
      realTitle: meta?.real_title || null,
    };
  }

  if (proj.id === 2 || name.includes('itc') || name.includes('royal') || btype.includes('hospitality') || btype.includes('hotel')) {
    return {
      kind: 'itc',
      imageUrl: proj.card_image_url || '/images/buildings/itc-royal-bengal.jpg',
      heightBadge: `${proj.num_floors || 30} Floors`,
    };
  }
  if (name.includes('skyline') || btype.includes('residential') || (proj.num_floors ?? 0) >= 35) {
    return {
      kind: 'skyline',
      imageUrl: proj.card_image_url || '/images/buildings/skyline-residency.jpg',
      heightBadge: `${proj.num_floors || 45} Floors`,
    };
  }
  if (name.includes('kairo') || name.includes('pavilion') || btype.includes('civic')) {
    return {
      kind: 'kairo',
      imageUrl: proj.card_image_url || '/images/buildings/kairo-pavilion.jpg',
      heightBadge: `${proj.num_floors || 15} Floors`,
    };
  }
  return {
    kind: archetype || 'commercial',
    imageUrl: proj.card_image_url || '/images/buildings/commercial-tower.jpg',
    heightBadge: `${proj.num_floors || 8} Floors`,
    matchedRealBuilding: Boolean(meta?.matched_real_building),
    realTitle: meta?.real_title || null,
  };
}

interface BuildingElevationSVGProps {
  kind: BuildingVisualKind;
  className?: string;
}

/**
 * Clean minimalist architectural line-art elevation SVG representing each project structure.
 */
export const BuildingElevationSVG: React.FC<BuildingElevationSVGProps> = ({ kind, className = '' }) => {
  if (kind === 'itc') {
    // Stepped terraced luxury hotel tower (ITC Royal Bengal silhouette)
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 92H108M18 92V72H102V92M26 72V54H94V72M36 54V34H84V54M46 34V18H74V34M54 18V11H66V18"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M28 72V92M40 72V92M52 72V92M68 72V92M80 72V92M92 72V92M48 34V54M60 18V54M72 34V54"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'skyline') {
    // Tall slender 45-storey residential high-rise silhouette
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M24 92H96M38 92V18L44 12H76L82 18V92M60 12V5M30 92V76H38M82 92V76H90"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M46 24H74M46 34H74M46 44H74M46 54H74M46 64H74M46 74H74M55 18V92M65 18V92"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'kairo') {
    // Monumental cantilevered civic/commercial pavilion silhouette
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M10 92H110M18 92V58H102V92M24 58V38H96V58M32 38L40 26H80L88 38"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M32 58V92M48 58V92M72 58V92M88 58V92M36 48H84M44 38V58M60 26V58M76 38V58"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'twin_towers') {
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M18 92H102M26 92V20L36 10L46 20V92M74 92V20L84 10L94 20V92M46 46H74M46 54H74"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M36 10V4M84 10V4M30 30H42M30 66H42M78 30H90M78 66H90"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'diagrid_curved' || kind === 'shard_pyramid') {
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M24 92H96M40 92C38 56 44 26 60 10C76 26 82 56 80 92"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M42 38L78 58M40 58L78 38M40 76L79 58M41 58L80 76"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'burj_spire' || kind === 'lattice_tower') {
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M24 92H96M34 92V70H44V48H52V28H57V14H63V28H68V48H76V70H86V92M60 14V4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M44 70H76M52 48H68M60 28V92"
          stroke="currentColor"
          strokeWidth="1.1"
          opacity="0.55"
        />
      </svg>
    );
  }

  if (kind === 'dome_monument') {
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M14 92H106M22 92V56H98V92M44 56V42C44 30 52 22 60 20C68 22 76 30 76 42V56M60 20V12M26 56V32M94 56V32"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (kind === 'tri_skypark') {
    return (
      <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
        <path
          d="M16 92H104M26 92V32H40V92M53 92V32H67V92M80 92V32H94V92M16 28C40 22 82 22 108 26L102 33H22Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Contemporary grid mid-rise commercial / cantilever tower
  return (
    <svg viewBox="0 0 120 100" fill="none" className={className} aria-hidden="true">
      <path
        d="M20 92H100M30 92V26H90V92M38 26V18H82V26"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M36 40H84M36 54H84M36 68H84M46 26V92M60 26V92M74 26V92"
        stroke="currentColor"
        strokeWidth="1.1"
        opacity="0.55"
      />
    </svg>
  );
};
