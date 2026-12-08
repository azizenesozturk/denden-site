// Editör hazır verileri: palet grupları ve hazır renk listeleri.
// PALETTE_GROUPS oyundaki presets.js'ten, READY_LISTS oyundaki palettes.js'teki
// öneri listelerinden (SUGGESTED_PALETTES) alındı; sitede salt okunur.

// 8 sütun; her grup kendi renk ailesinden 8 ton.
export const PALETTE_GROUPS = [
  { name: 'Gri', colors: ['#FFFFFF', '#E5E7EB', '#C4CBD8', '#9AA4B5', '#6B7280', '#475063', '#2B3240', '#111318'] },
  { name: 'Kırmızı', colors: ['#FFE4E6', '#FCA5A5', '#F87171', '#EF4444', '#DC2626', '#B91C1C', '#7F1D1D', '#3F0A0A'] },
  { name: 'Turuncu / Sarı', colors: ['#FFF7CC', '#FDE68A', '#FACC15', '#F59E0B', '#FB923C', '#EA580C', '#C2410C', '#7C2D12'] },
  { name: 'Yeşil', colors: ['#DCFCE7', '#86EFAC', '#4ADE80', '#22C55E', '#16A34A', '#15803D', '#166534', '#052E16'] },
  { name: 'Camgöbeği / Mavi', colors: ['#CFFAFE', '#67E8F9', '#22D3EE', '#06B6D4', '#0891B2', '#0E7490', '#155E75', '#083344'] },
  { name: 'Mavi / Mor', colors: ['#DBEAFE', '#93C5FD', '#60A5FA', '#3B82F6', '#6366F1', '#8B5CF6', '#6D28D9', '#3B0764'] },
  { name: 'Pembe', colors: ['#FCE7F3', '#FBCFE8', '#F9A8D4', '#F472B6', '#EC4899', '#DB2777', '#9D174D', '#500724'] },
  { name: 'Kahverengi', colors: ['#F5EDE3', '#E7D3B5', '#D2B48C', '#B08968', '#8B5E3C', '#6B4423', '#4A2C17', '#24140A'] }
];

// "Hazır" sekmesindeki listeler.
export const READY_LISTS = [
  {
    name: 'DenDen',
    colors: ['#1A2626', '#2C3E3E', '#C1AB85', '#D2B17F', '#7BA7AF', '#F3701E', '#B2E50F', '#C94E44']
  },
  {
    name: 'Ten tonları',
    colors: [
      '#fff1e6', '#ffe0c2', '#ffd0a8', '#f5b98e', '#e8a272', '#d98e5f',
      '#c67b4e', '#ae6740', '#935433', '#7a452a', '#5f3520', '#452617'
    ]
  },
  {
    name: 'Pastel',
    colors: [
      '#ffd1dc', '#ffe5b4', '#fff5ba', '#d4f0c0', '#c1f0e8', '#c7e9ff',
      '#d6d6ff', '#e5d4ff', '#ffd6f5', '#ffc9b9', '#d9f2d0', '#f2e8d5'
    ]
  },
  {
    name: 'Neon',
    colors: [
      '#ff0055', '#ff3d00', '#ff9500', '#ffea00', '#b6ff00', '#39ff14',
      '#00ff9f', '#00e5ff', '#008cff', '#5b00ff', '#c400ff', '#ff00c8'
    ]
  },
  {
    name: 'Toprak',
    colors: [
      '#2e2016', '#4a3423', '#654a32', '#7f5e3e', '#9b7b52', '#b99a6b',
      '#c7a34a', '#a67c2e', '#6e7f3c', '#4f6234', '#36462b', '#8c6239'
    ]
  },
  {
    name: 'Gece',
    colors: [
      '#0b0f1a', '#111827', '#1b2440', '#232e52', '#2e3a63', '#3a2e5c',
      '#4a2e5c', '#5b2e5c', '#2b1b3d', '#1a1230', '#08080f', '#000000'
    ]
  },
  {
    name: 'Retro 8-bit',
    colors: [
      '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f',
      '#c2c3c7', '#fff1e8', '#ff004d', '#ffa300', '#ffec27', '#29adff'
    ]
  }
];
