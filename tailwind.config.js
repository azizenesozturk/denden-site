// Tailwind v3: sayfalardaki eski satır içi tailwind.config'lerin birleşimi.
// Derleme: npm run build:css (src/tailwind.css → css/site.css). Tailwind sınıfı değişince css/site.css de commit'lenir.
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './*.html',
    './*.js',
    './admin/**/*.js',
    './editor/**/*.js'
  ],
  theme: {
    extend: {
      colors: {
        bg: '#1A2626',
        card: '#2C3E3E',
        text: '#C1AB85',
        heading: '#7BA7AF',
        krem: '#F3E9D2',
        accent: '#F3701E',
        highlight: '#B2E50F',
        danger: { DEFAULT: '#C94E44', yazi: '#F08A80' }, // yazi: admin'deki okunur kırmızı yazı
        kolay: '#88FF5F',
        orta: '#DBEE00',
        zor: '#ED254E',
        // hakkimda.html
        filmRenk: '#c200fb',
        muzikRenk: '#e6006a',
        dizi: '#f7c8ff',
        anime: '#dde3f2'
      }
    }
  },
  // JS'te parça parça birleştirilen sınıflar (tarayıcı taramasıyla bulunanlar; bkz. scripts/tailwind-kontrol.mjs)
  safelist: []
};
