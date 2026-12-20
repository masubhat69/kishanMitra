// Bespoke fine-line editorial agricultural illustrations in KishanMitra's
// warm cream (#F3ECDE), chocolate brown (#79543A), muted peach (#F4DCC4), and espresso (#3B3028) palette.

export function TerraceHillsBackdrop({ className = '' }) {
  return (
    <svg
      className={`agro-terrace-svg ${className}`}
      viewBox="0 0 600 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="520" cy="36" r="22" fill="#F4DCC4" fillOpacity="0.65" />
      <path
        d="M0 95 Q120 55 240 82 T480 68 T600 84 L600 140 L0 140 Z"
        fill="#EEE7DA"
        fillOpacity="0.65"
      />
      <path
        d="M0 112 Q150 76 300 98 T600 94"
        stroke="#79543A"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />
      <path
        d="M0 126 Q180 94 360 114 T600 108"
        stroke="#79543A"
        strokeOpacity="0.16"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function WheatStalkMotif({ className = '' }) {
  return (
    <svg
      className={`agro-wheat-svg ${className}`}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M32 56 V14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M32 42 C25 40 21 34 22 28 C28 30 32 36 32 42 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M32 42 C39 40 43 34 42 28 C36 30 32 36 32 42 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M32 30 C25 28 21 22 22 16 C28 18 32 24 32 30 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M32 30 C39 28 43 22 42 16 C36 18 32 24 32 30 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.4" />
      <path d="M32 16 C29 11 30 7 32 5 C34 7 35 11 32 16 Z" fill="currentColor" />
    </svg>
  );
}

export function CropSvg({ crop, className = '' }) {
  const key = String(crop || '').toLowerCase();
  return (
    <svg
      className={`crop-svg-icon ${className}`}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {key === 'tomato' && (
        <>
          <circle cx="24" cy="27" r="13" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M24 14 C22 10 25 8 27 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18 15 L24 17 L30 15 L26 12 L22 12 Z" fill="currentColor" />
        </>
      )}
      {key === 'potato' && (
        <>
          <ellipse cx="24" cy="26" rx="14" ry="10" transform="rotate(-12 24 26)" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="19" cy="24" r="1.3" fill="currentColor" />
          <circle cx="27" cy="29" r="1.3" fill="currentColor" />
          <circle cx="30" cy="22" r="1" fill="currentColor" />
        </>
      )}
      {key === 'cauliflower' && (
        <>
          <path d="M15 26 C12 20 17 14 24 15 C31 14 36 20 33 26 C35 31 30 35 24 34 C18 35 13 31 15 26 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M13 30 C16 37 32 37 35 30" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
      {key === 'cabbage' && (
        <>
          <circle cx="24" cy="25" r="13" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M16 20 C21 25 27 25 32 20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M17 31 C22 27 26 27 31 31" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {key === 'onion' && (
        <>
          <path d="M24 12 C24 16 35 20 35 29 C35 35 30 38 24 38 C18 38 13 35 13 29 C13 20 24 16 24 12 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M24 12 V7 M21 11 L24 7 L27 11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {key === 'leafy greens' && (
        <>
          <path d="M24 38 V16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M24 32 C15 30 12 20 18 14 C23 18 24 25 24 32 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.7" />
          <path d="M24 28 C33 26 36 16 30 10 C25 14 24 21 24 28 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.7" />
        </>
      )}
      {key === 'cucumber' && (
        <>
          <rect x="10" y="20" width="28" height="10" rx="5" transform="rotate(-22 24 25)" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="20" cy="25" r="1" fill="currentColor" />
          <circle cx="28" cy="22" r="1" fill="currentColor" />
        </>
      )}
      {key === 'carrot' && (
        <>
          <path d="M17 18 L31 18 L24 39 Z" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M24 18 V11 M20 17 L17 12 M28 17 L31 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {!['tomato', 'potato', 'cauliflower', 'cabbage', 'onion', 'leafy greens', 'cucumber', 'carrot'].includes(key) && (
        <>
          <circle cx="24" cy="24" r="12" fill="#F4DCC4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M24 18 V30 M18 24 H30" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function AgroEmptyState({ title, subtitle }) {
  return (
    <div className="agro-empty-state">
      <svg className="agro-empty-svg" viewBox="0 0 120 72" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M10 58 Q60 40 110 58" stroke="#79543A" strokeOpacity="0.35" strokeWidth="1.6" />
        <path d="M60 50 V24" stroke="#79543A" strokeWidth="2" strokeLinecap="round" />
        <path d="M60 36 C50 34 46 25 51 19 C57 22 60 29 60 36 Z" fill="#F4DCC4" stroke="#79543A" strokeWidth="1.6" />
        <path d="M60 32 C70 30 74 21 69 15 C63 18 60 25 60 32 Z" fill="#F4DCC4" stroke="#79543A" strokeWidth="1.6" />
      </svg>
      <strong>{title}</strong>
      {subtitle && <p className="muted small">{subtitle}</p>}
    </div>
  );
}
