import { useId } from 'react';

interface CampusBuildingVectorProps {
  className?: string;
  variant?: 'desktop' | 'mobile';
  preserveAspectRatio?: string;
  ariaHidden?: boolean;
}

export function CampusBuildingVector({
  className = 'w-full h-auto',
  variant = 'desktop',
  preserveAspectRatio = 'xMidYMid meet',
  ariaHidden = false,
}: CampusBuildingVectorProps) {
  const uid = useId().replace(/:/g, '');
  const skyGlowId = `${uid}-skyGlow`;
  const sunGlowId = `${uid}-sunGlow`;
  const roofId = `${uid}-roofGrad`;
  const glassId = `${uid}-glassGrad`;
  const plazaId = `${uid}-plazaGrad`;
  const lawnId = `${uid}-lawnGrad`;
  const horizFadeId = `${uid}-horizFade`;
  const vertFadeId = `${uid}-vertFade`;
  const horizMaskId = `${uid}-horizMask`;
  const vertMaskId = `${uid}-vertMask`;

  const viewBox = variant === 'mobile' ? '18 32 724 338' : '0 8 760 364';

  return (
    <svg
      viewBox={viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={ariaHidden ? undefined : 'img'}
      aria-hidden={ariaHidden || undefined}
      aria-label={ariaHidden ? undefined : 'Ilustrasi vektor gedung kampus Universitas Mayasari Bakti'}
      className={className}
      preserveAspectRatio={preserveAspectRatio}
    >
      <defs>
        {/* Ambient sky mist that dissolves organically into any surrounding surface */}
        <radialGradient id={skyGlowId} cx="50%" cy="46%" r="50%" fx="50%" fy="42%">
          <stop offset="0%" stopColor="#D1FAE5" stopOpacity="0.58" />
          <stop offset="56%" stopColor="#ECFDF5" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Subtle warm daylight halo behind central tower */}
        <radialGradient id={sunGlowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FEF9C3" stopOpacity="0.48" />
          <stop offset="55%" stopColor="#ECFDF5" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        {/* Architectural materials */}
        <linearGradient id={roofId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#234846" />
          <stop offset="100%" stopColor="#122B2A" />
        </linearGradient>

        <linearGradient id={glassId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0F6B55" />
          <stop offset="48%" stopColor="#0A4A3B" />
          <stop offset="100%" stopColor="#062F26" />
        </linearGradient>

        <linearGradient id={plazaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#DCE4EE" />
          <stop offset="55%" stopColor="#E9EEF5" />
          <stop offset="100%" stopColor="#F8FAFC" stopOpacity="0.25" />
        </linearGradient>

        <linearGradient id={lawnId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.7" />
          <stop offset="60%" stopColor="#6EE7B7" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#6EE7B7" stopOpacity="0" />
        </linearGradient>

        {/* Feathered horizontal + bottom edge fade masks so ground and landscape dissolve completely inside both viewBoxes */}
        <linearGradient id={horizFadeId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000000" />
          <stop offset="5%" stopColor="#000000" />
          <stop offset="16%" stopColor="#FFFFFF" />
          <stop offset="84%" stopColor="#FFFFFF" />
          <stop offset="95%" stopColor="#000000" />
          <stop offset="100%" stopColor="#000000" />
        </linearGradient>

        <linearGradient id={vertFadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="72%" stopColor="#FFFFFF" />
          <stop offset="91%" stopColor="#000000" />
          <stop offset="100%" stopColor="#000000" />
        </linearGradient>

        <mask id={horizMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="760" height="372">
          <rect x="0" y="0" width="760" height="372" fill={`url(#${horizFadeId})`} />
        </mask>

        <mask id={vertMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="760" height="372">
          <rect x="0" y="0" width="760" height="372" fill={`url(#${vertFadeId})`} />
        </mask>
      </defs>

      {/* Soft transparent-backed atmospheric glow */}
      <ellipse cx="380" cy="175" rx="350" ry="148" fill={`url(#${skyGlowId})`} />
      <circle cx="380" cy="118" r="118" fill={`url(#${sunGlowId})`} />

      {/* Feathered clouds */}
      <ellipse cx="152" cy="78" rx="68" ry="15" fill="#FFFFFF" fillOpacity="0.65" />
      <ellipse cx="182" cy="84" rx="44" ry="11" fill="#FFFFFF" fillOpacity="0.48" />
      <ellipse cx="606" cy="68" rx="78" ry="16" fill="#FFFFFF" fillOpacity="0.6" />
      <ellipse cx="574" cy="75" rx="46" ry="11" fill="#FFFFFF" fillOpacity="0.45" />

      {/* Feathered horizon, landscape lawn & U-shaped plaza (zero hard edges) */}
      <g mask={`url(#${horizMaskId})`}>
        <g mask={`url(#${vertMaskId})`}>
          {/* Distant hillside contour */}
          <path
            d="M14 252 Q125 224 250 245 T515 240 T746 250 L746 292 L14 292 Z"
            fill="#BBF7D0"
            fillOpacity="0.48"
          />
          <path
            d="M36 264 Q190 244 380 258 T724 260 L724 292 L36 292 Z"
            fill="#A7F3D0"
            fillOpacity="0.44"
          />

          {/* Soft campus lawn tapering naturally to transparent */}
          <ellipse cx="380" cy="298" rx="355" ry="54" fill={`url(#${lawnId})`} />

          {/* Landscaped U-shaped campus courtyard */}
          <path
            d="M150 272 L610 272 L654 328 C584 346 480 352 380 352 C280 352 176 346 106 328 Z"
            fill={`url(#${plazaId})`}
          />

          {/* Subtle central green garden island & promenade trim */}
          <path
            d="M286 308 C316 318 348 321 380 321 C412 321 444 318 474 308 C444 300 412 297 380 297 C348 297 316 300 286 308 Z"
            fill="#6EE7B7"
            fillOpacity="0.42"
          />
          <path
            d="M140 326 C208 342 294 348 380 348 C466 348 552 342 620 326"
            stroke="#0A7A5A"
            strokeOpacity="0.18"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="7 8"
          />
        </g>

        {/* Left & Right flanking campus trees */}
        <circle cx="92" cy="238" r="22" fill="#34D399" fillOpacity="0.42" />
        <circle cx="114" cy="244" r="18" fill="#10B981" fillOpacity="0.52" />
        <circle cx="76" cy="250" r="14" fill="#059669" fillOpacity="0.45" />
        <circle cx="668" cy="238" r="23" fill="#34D399" fillOpacity="0.42" />
        <circle cx="644" cy="245" r="18" fill="#10B981" fillOpacity="0.52" />
        <circle cx="686" cy="251" r="14" fill="#059669" fillOpacity="0.45" />
      </g>

      {/* Crisp Building Ground Shadow */}
      <ellipse cx="380" cy="274" rx="268" ry="8.5" fill="#064E3B" fillOpacity="0.14" />

      {/* ==================== LEFT ACADEMIC WING ==================== */}
      {/* Pitched Standing-Seam Roof */}
      <polygon points="122,124 188,92 318,92 336,124" fill={`url(#${roofId})`} />
      <line x1="188" y1="92" x2="318" y2="92" stroke="#527D7A" strokeWidth="2" />
      <rect x="122" y="122" width="214" height="4" fill="#0C1F1E" />

      {/* Left Wing Structural Body */}
      <rect x="130" y="126" width="206" height="145" fill="#FFFFFF" />
      <rect x="130" y="126" width="42" height="145" fill="#E8EEF4" />
      {/* Side overhang canopy & stairs */}
      <rect x="116" y="246" width="24" height="5" rx="1" fill="#CBD5E1" />
      <rect x="120" y="251" width="14" height="20" fill="#94A3B8" fillOpacity="0.32" />

      {/* Left Curtain Glass Wall */}
      <rect x="178" y="134" width="152" height="131" fill={`url(#${glassId})`} />
      {/* Daylight Glass Sheen */}
      <polygon points="178,134 252,134 202,265 178,265" fill="#FFFFFF" fillOpacity="0.08" />
      {/* Horizontal Floor Slabs */}
      <rect x="178" y="165" width="152" height="4.5" fill="#E2E8F0" />
      <rect x="178" y="198" width="152" height="4.5" fill="#E2E8F0" />
      <rect x="178" y="231" width="152" height="4.5" fill="#E2E8F0" />
      {/* Crisp Architectural Pilasters */}
      <rect x="172" y="126" width="10" height="145" fill="#FFFFFF" />
      <rect x="208" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="244" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="280" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="316" y="126" width="10" height="145" fill="#FFFFFF" />
      {[194, 230, 266, 302].map((x) => (
        <line
          key={`lm-${x}`}
          x1={x}
          y1="134"
          x2={x}
          y2="265"
          stroke="#A7F3D0"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ))}
      <rect x="130" y="265" width="206" height="6" fill="#94A3B8" />

      {/* ==================== RIGHT ACADEMIC WING ==================== */}
      {/* Pitched Standing-Seam Roof */}
      <polygon points="424,124 442,92 572,92 638,124" fill={`url(#${roofId})`} />
      <line x1="442" y1="92" x2="572" y2="92" stroke="#527D7A" strokeWidth="2" />
      <rect x="424" y="122" width="214" height="4" fill="#0C1F1E" />

      {/* Right Wing Structural Body */}
      <rect x="424" y="126" width="206" height="145" fill="#FFFFFF" />
      <rect x="588" y="126" width="42" height="145" fill="#E8EEF4" />
      <rect x="620" y="246" width="24" height="5" rx="1" fill="#CBD5E1" />
      <rect x="626" y="251" width="14" height="20" fill="#94A3B8" fillOpacity="0.32" />

      {/* Right Curtain Glass Wall */}
      <rect x="430" y="134" width="152" height="131" fill={`url(#${glassId})`} />
      <polygon points="456,134 532,134 480,265 430,265" fill="#FFFFFF" fillOpacity="0.08" />
      <rect x="430" y="165" width="152" height="4.5" fill="#E2E8F0" />
      <rect x="430" y="198" width="152" height="4.5" fill="#E2E8F0" />
      <rect x="430" y="231" width="152" height="4.5" fill="#E2E8F0" />
      <rect x="434" y="126" width="10" height="145" fill="#FFFFFF" />
      <rect x="471" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="507" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="543" y="126" width="9" height="145" fill="#FFFFFF" />
      <rect x="578" y="126" width="10" height="145" fill="#FFFFFF" />
      {[456, 492, 528, 564].map((x) => (
        <line
          key={`rm-${x}`}
          x1={x}
          y1="134"
          x2={x}
          y2="265"
          stroke="#A7F3D0"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ))}
      <rect x="424" y="265" width="206" height="6" fill="#94A3B8" />

      {/* ==================== CENTER ATRIUM & CREST TOWER ==================== */}
      <rect x="322" y="116" width="116" height="155" fill="#F8FAFC" />
      {/* Subtle vertical shadow separation against wings */}
      <rect x="322" y="116" width="3" height="155" fill="#CBD5E1" fillOpacity="0.7" />
      <rect x="435" y="116" width="3" height="155" fill="#CBD5E1" fillOpacity="0.7" />

      {/* Upper Crest Pediment */}
      <rect x="336" y="92" width="88" height="38" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.25" />
      <polygon points="376,92 380,72 384,92" fill="#94A3B8" />
      <rect x="336" y="90" width="88" height="5" fill="#0A7A5A" />

      {/* UMB Campus Crest Emblem */}
      <circle cx="380" cy="110" r="10.5" fill="#0A7A5A" />
      <circle cx="380" cy="110" r="6.8" fill="#FFFFFF" />
      <path d="M376 109 Q380 106 384 109 L384 113 Q380 111 376 113 Z" fill="#F6C324" />
      <rect x="351" y="123" width="58" height="3" rx="1.5" fill="#0A7A5A" fillOpacity="0.75" />
      <rect x="360" y="129" width="40" height="2.2" rx="1.1" fill="#EF7E2B" fillOpacity="0.88" />

      {/* Center Glass Curtain Wall */}
      <rect x="334" y="138" width="92" height="106" fill={`url(#${glassId})`} />
      <polygon points="334,138 386,138 352,244 334,244" fill="#FFFFFF" fillOpacity="0.1" />
      <line x1="357" y1="138" x2="357" y2="244" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <line x1="380" y1="138" x2="380" y2="244" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <line x1="403" y1="138" x2="403" y2="244" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="334" y="164" width="92" height="4" fill="#CBD5E1" />
      <rect x="334" y="191" width="92" height="4" fill="#CBD5E1" />
      <rect x="334" y="218" width="92" height="4" fill="#CBD5E1" />

      {/* Main Entrance Canopy / Porte-cochere */}
      <polygon points="314,242 446,242 438,249 322,249" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />
      <rect x="334" y="249" width="92" height="22" fill="#0E2922" />
      {/* Subtle warm interior lobby glow */}
      <rect x="356" y="253" width="48" height="18" fill="#FDE68A" fillOpacity="0.22" />
      <rect x="344" y="249" width="5" height="22" fill="#F8FAFC" />
      <rect x="411" y="249" width="5" height="22" fill="#F8FAFC" />

      {/* Foreground Flagpole & Manicured Architectural Hedge Planters */}
      <line x1="380" y1="210" x2="380" y2="288" stroke="#64748B" strokeWidth="1.4" />
      <path
        d="M174 273 Q182 263 192 268 Q200 262 210 268 Q218 265 224 273 Z"
        fill="#10B981"
        fillOpacity="0.58"
      />
      <path
        d="M536 273 Q544 265 552 268 Q562 262 570 268 Q578 263 586 273 Z"
        fill="#10B981"
        fillOpacity="0.58"
      />
      <path
        d="M322 308 Q340 301 380 301 Q420 301 438 308 Q420 314 380 314 Q340 314 322 308 Z"
        fill="#059669"
        fillOpacity="0.34"
      />
    </svg>
  );
}
