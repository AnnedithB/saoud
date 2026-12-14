import { Amiri, Noto_Nastaliq_Urdu } from 'next/font/google';

/**
 * Script faces for the quote (shared by the portfolio and the world).
 * Not preloaded: they are only needed where Urdu / Arabic text appears, never for LCP.
 * Apply `.variable` / `.className` only on the elements that carry that script.
 */
export const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '600'],
  display: 'swap',
  preload: false,
  variable: '--font-nastaliq',
});

export const amiri = Amiri({
  subsets: ['arabic'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-amiri',
});
