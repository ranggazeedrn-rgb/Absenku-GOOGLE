import { useId } from 'react';

export function CampusBuildingVector({ className = 'w-full h-auto' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const skyId = `${uid}-skyGrad`;
  const roofId = `${uid}-roofGrad`;
  const glassId = `${uid}-glassGrad`;
  const plazaId = `${uid}-plazaGrad`;
  const lawnId = `${uid}-lawnGrad`;

  return (
    <svg
      viewBox="0 0 800 420"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Ilustrasi vektor gedung kampus Universitas Mayasari Bakti"
      className={className}
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E6F4EF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#F8FAFC" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id={roofId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#214242" />
          <stop offset="100%" stopColor="#142C2C" />
        </linearGradient>
        <linearGradient id={glassId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0E5E4B" />
          <stop offset="50%" stopColor="#0A4638" />
          <stop offset="100%" stopColor="#073329" />
        </linearGradient>
        <linearGradient id={plazaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id={lawnId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#6EE7B7" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* Soft distant horizon & clouds */}
      <rect x="0" y="0" width="800" height="420" fill={`url(#${skyId})`} rx="24" />
      <ellipse cx="160" cy="88" rx="78" ry="18" fill="#FFFFFF" fillOpacity="0.7" />
      <ellipse cx="640" cy="72" rx="92" ry="20" fill="#FFFFFF" fillOpacity="0.65" />
      <path
        d="M0 262 Q120 245 240 260 T520 256 T800 264 L800 310 L0 310 Z"
        fill="#D1FAE5"
        fillOpacity="0.6"
      />

      {/* Distant surrounding trees & campus greenery */}
      <circle cx="95" cy="255" r="24" fill="#10B981" fillOpacity="0.45" />
      <circle cx="122" cy="260" r="18" fill="#059669" fillOpacity="0.5" />
      <circle cx="678" cy="255" r="26" fill="#10B981" fillOpacity="0.45" />
      <circle cx="708" cy="262" r="20" fill="#059669" fillOpacity="0.5" />

      {/* Ground & landscaped plaza */}
      <path d="M0 295 L800 295 L800 420 L0 420 Z" fill={`url(#${lawnId})`} />
      {/* Paved courtyard matching photo's U-shaped plaza */}
      <path
        d="M175 292 L625 292 L675 372 C610 398 490 406 400 406 C310 406 190 398 125 372 Z"
        fill={`url(#${plazaId})`}
      />
      <path
        d="M150 375 C215 398 310 406 400 406 C490 406 585 398 650 375"
        stroke="#0A7A5A"
        strokeOpacity="0.28"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="10 8"
      />

      {/* Building Shadow */}
      <ellipse cx="400" cy="296" rx="265" ry="10" fill="#064E3B" fillOpacity="0.14" />

      {/* ==================== CENTER ATRIUM TOWER ==================== */}
      <rect x="344" y="138" width="112" height="154" fill="#F1F5F9" />
      <rect x="358" y="116" width="84" height="36" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
      <polygon points="396,116 400,98 404,116" fill="#94A3B8" />
      <rect x="358" y="114" width="84" height="5" fill="#0A7A5A" />

      {/* Miniature Universitas Mayasari Bakti Crest on Center Facade */}
      <circle cx="400" cy="133" r="10" fill="#0A7A5A" />
      <circle cx="400" cy="133" r="6.5" fill="#FFFFFF" />
      <path d="M396 132 Q400 129 404 132 L404 136 Q400 134 396 136 Z" fill="#F6C324" />
      <rect x="372" y="146" width="56" height="3" rx="1.5" fill="#0A7A5A" fillOpacity="0.7" />
      <rect x="380" y="152" width="40" height="2.5" rx="1.25" fill="#EF7E2B" fillOpacity="0.85" />

      {/* Center Glass Curtain Wall */}
      <rect x="356" y="160" width="88" height="106" fill={`url(#${glassId})`} />
      <line x1="378" y1="160" x2="378" y2="266" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <line x1="400" y1="160" x2="400" y2="266" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <line x1="422" y1="160" x2="422" y2="266" stroke="#A7F3D0" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="356" y="185" width="88" height="4" fill="#CBD5E1" />
      <rect x="356" y="212" width="88" height="4" fill="#CBD5E1" />
      <rect x="356" y="239" width="88" height="4" fill="#CBD5E1" />

      {/* Entrance Canopy / Porte-cochere */}
      <polygon points="336,264 464,264 456,271 344,271" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="1" />
      <rect x="356" y="271" width="88" height="21" fill="#0F2922" />
      <rect x="366" y="271" width="5" height="21" fill="#F1F5F9" />
      <rect x="429" y="271" width="5" height="21" fill="#F1F5F9" />

      {/* ==================== LEFT WING ==================== */}
      <polygon points="154,142 222,115 338,115 358,142" fill={`url(#${roofId})`} />
      <line x1="222" y1="115" x2="338" y2="115" stroke="#475569" strokeWidth="2" />
      <rect x="162" y="142" width="196" height="150" fill="#F8FAFC" />
      <rect x="162" y="142" width="38" height="150" fill="#E2E8F0" />
      <rect x="148" y="266" width="22" height="5" fill="#CBD5E1" />
      <rect x="152" y="271" width="12" height="21" fill="#94A3B8" fillOpacity="0.35" />

      <rect x="206" y="150" width="146" height="136" fill={`url(#${glassId})`} />
      <rect x="206" y="182" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="206" y="216" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="206" y="250" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="200" y="142" width="10" height="150" fill="#FFFFFF" />
      <rect x="234" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="268" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="302" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="336" y="142" width="10" height="150" fill="#FFFFFF" />
      {[219, 253, 287, 321].map((x) => (
        <line
          key={`lm-${x}`}
          x1={x}
          y1="150"
          x2={x}
          y2="286"
          stroke="#6EE7B7"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ))}
      <rect x="162" y="286" width="196" height="6" fill="#94A3B8" />

      {/* ==================== RIGHT WING ==================== */}
      <polygon points="442,142 462,115 578,115 646,142" fill={`url(#${roofId})`} />
      <line x1="462" y1="115" x2="578" y2="115" stroke="#475569" strokeWidth="2" />
      <rect x="442" y="142" width="196" height="150" fill="#F8FAFC" />
      <rect x="600" y="142" width="38" height="150" fill="#E2E8F0" />
      <rect x="630" y="266" width="22" height="5" fill="#CBD5E1" />
      <rect x="636" y="271" width="12" height="21" fill="#94A3B8" fillOpacity="0.35" />

      <rect x="448" y="150" width="146" height="136" fill={`url(#${glassId})`} />
      <rect x="448" y="182" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="448" y="216" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="448" y="250" width="146" height="4.5" fill="#E2E8F0" />
      <rect x="454" y="142" width="10" height="150" fill="#FFFFFF" />
      <rect x="489" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="523" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="557" y="142" width="9" height="150" fill="#FFFFFF" />
      <rect x="590" y="142" width="10" height="150" fill="#FFFFFF" />
      {[474, 508, 542, 576].map((x) => (
        <line
          key={`rm-${x}`}
          x1={x}
          y1="150"
          x2={x}
          y2="286"
          stroke="#6EE7B7"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ))}
      <rect x="442" y="286" width="196" height="6" fill="#94A3B8" />

      {/* Foreground Flagpole & Campus Bushes */}
      <line x1="400" y1="226" x2="400" y2="294" stroke="#64748B" strokeWidth="1.5" />
      <circle cx="295" cy="340" r="8" fill="#0A7A5A" fillOpacity="0.65" />
      <circle cx="505" cy="340" r="8" fill="#0A7A5A" fillOpacity="0.65" />
      <circle cx="482" cy="362" r="10" fill="#10B981" fillOpacity="0.55" />
      <circle cx="316" cy="360" r="6" fill="#10B981" fillOpacity="0.5" />
    </svg>
  );
}
