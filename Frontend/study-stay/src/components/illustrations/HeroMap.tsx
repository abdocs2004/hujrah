// رسم توضيحي: خريطة مبسطة لجامعة تحيط بها حلقات المسافة وعقارات قريبة
export const HeroMap = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 520 400" className={className} role="img" aria-label="رسم توضيحي لعقارات قريبة من الجامعة">
    <defs>
      <radialGradient id="hm-glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#F5AD2F" stopOpacity="0.28" /><stop offset="100%" stopColor="#F5AD2F" stopOpacity="0" /></radialGradient>
    </defs>
    <g fill="none" stroke="#ffffff" strokeOpacity="0.14" strokeWidth="1.4">
      <path d="M0 300 Q120 250 210 285 T400 250 T520 270" />
      <path d="M0 120 Q90 150 170 110 T330 130 T520 90" />
      <path d="M90 0 Q110 120 80 220 T100 400" />
      <path d="M420 0 Q400 130 440 230 T410 400" />
      <path d="M0 200 H520" strokeDasharray="3 7" />
    </g>
    <circle cx="260" cy="200" r="170" fill="url(#hm-glow)" />
    <circle cx="260" cy="200" r="150" fill="none" stroke="#7ABDC2" strokeOpacity="0.45" strokeDasharray="4 8" strokeWidth="1.6" />
    <circle cx="260" cy="200" r="100" fill="none" stroke="#7ABDC2" strokeOpacity="0.6" strokeDasharray="4 8" strokeWidth="1.6" />
    <circle cx="260" cy="200" r="52" fill="none" stroke="#F5AD2F" strokeOpacity="0.7" strokeWidth="1.8" />
    <g transform="translate(260 200)">
      <rect x="-30" y="-30" width="60" height="60" rx="18" fill="#F5AD2F" />
      <path d="M-14 14V-2c0-8 6-14 14-14s14 6 14 14V14z" fill="#0B3F4A" />
      <circle cy="-22" r="3" fill="#0B3F4A" />
    </g>
    {[
      { x: 175, y: 150, p: '٢٬٥٠٠' }, { x: 340, y: 140, p: '١٬٨٠٠' }, { x: 380, y: 255, p: '٣٬٢٠٠' },
      { x: 170, y: 270, p: '١٬٥٠٠' }, { x: 300, y: 310, p: '٢٬١٠٠' },
    ].map((pin) => (
      <g key={pin.p} transform={`translate(${pin.x} ${pin.y})`}>
        <rect x="-34" y="-34" width="68" height="28" rx="14" fill="#ffffff" />
        <path d="M-6 -7l6 9 6-9z" fill="#ffffff" />
        <text x="0" y="-15" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0E4F5C" fontFamily="IBM Plex Sans Arabic, sans-serif">{pin.p}</text>
      </g>
    ))}
    <text x="260" y="262" textAnchor="middle" fontSize="12" fontWeight="600" fill="#ffffff" fillOpacity="0.8" fontFamily="IBM Plex Sans Arabic, sans-serif">الجامعة</text>
    <text x="352" y="218" fontSize="11" fill="#acd7da" fontFamily="IBM Plex Sans Arabic, sans-serif">٢ كم</text>
  </svg>
);
