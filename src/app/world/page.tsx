import { Dialogs, TextMirror } from '@/components/world/server';
import { Town } from '@/components/world/town';

/**
 * The whole website is an explorable pixel town. Dialogs are server-rendered real DOM; a visually-hidden
 * mirror carries the full text for SEO and screen readers. /portfolio is the classic, non-game view.
 */
export const metadata = { title: "Explore the world | Saoud Ahmed" };

export default function WorldPage() {
  return (
    <main className="flex-1">
      <a
        href="/portfolio"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-amber focus:px-4 focus:py-2 focus:text-ink"
      >
        Skip to the portfolio view
      </a>
      <Town dialogs={<Dialogs />} />
      <TextMirror />
    </main>
  );
}
