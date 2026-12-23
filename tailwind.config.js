import typography from '@tailwindcss/typography'
import plugin from 'tailwindcss/plugin'

/** @type {import('tailwindcss').Config} */
// 讓 CSS 變數顏色也能搭配透明度（例如 bg-ink/40）
const tone = (name) => `color-mix(in srgb, var(${name}) calc(<alpha-value> * 100%), transparent)`

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // 觸控裝置點過之後不要殘留 hover 樣式
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: tone('--ink'), soft: tone('--ink-soft'), faint: tone('--ink-faint') },
        line: tone('--line'),
        mist: tone('--mist'),
        sea: tone('--sea'),
        coral: { DEFAULT: tone('--coral'), deep: tone('--coral-deep'), soft: tone('--coral-soft') },
      },
      fontFamily: {
        sans: ['"Noto Sans TC"', '"PingFang TC"', '"Microsoft JhengHei"', 'sans-serif'],
        journal: ['"LXGW WenKai TC"', '"Noto Sans TC"', '"PingFang TC"', 'serif'],
      },
      boxShadow: {
        panel: '0 1px 2px rgb(22 52 75 / .06), 0 12px 32px -8px rgb(22 52 75 / .22)',
        float: '0 1px 2px rgb(22 52 75 / .08), 0 4px 14px -4px rgb(22 52 75 / .2)',
      },
    },
  },
  plugins: [
    typography,
    // 不能放在 screens：raw 條件會讓 max-md: 這類規則全部失效
    plugin(({ addVariant }) => {
      addVariant('touch', '@media (pointer: coarse)')
      addVariant('short', '@media (max-height: 480px)')
    }),
  ],
}
