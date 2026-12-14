import { Fraunces } from 'next/font/google';

/** True italic for editorial accents (the root layout only loads the upright cut). */
export const frauncesItalic = Fraunces({
  subsets: ['latin'],
  style: 'italic',
  display: 'optional',
  variable: '--font-fraunces-italic',
});
