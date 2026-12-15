import { quote } from '@/content/profile';
import { amiri, nastaliq } from '@/fonts/script';
import { QuoteScene } from '../pixel/quote-scene';
import { QuoteSanctum } from '../quote-sanctum';
import { ScriptText } from '../script-text';

export function Quote() {
  return (
    <section className="pf-quote" aria-labelledby="pf-quote-title" data-spy-world="stone" data-spy-nav="contact">
      <QuoteScene />
      <QuoteSanctum />
      <div className="pf-wrap pf-quote-inner">
        <h2 id="pf-quote-title" className="pf-quote-title">A line I keep</h2>
        <figure className="pf-quote-figure">
          <blockquote>
            <ScriptText as="p" lang="ur" className="pf-quote-ur" fontClass={nastaliq.className}>
              {quote.ur}
            </ScriptText>
          </blockquote>
          <figcaption className="pf-quote-translations">
            <span className="sr-only">Translations</span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">English</span>
              <span lang="en" className="pf-quote-en">{quote.en}</span>
            </span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">العربية · Arabic</span>
              <ScriptText lang="ar" className="pf-quote-ar" fontClass={amiri.className}>
                {quote.ar}
              </ScriptText>
            </span>
            <span className="pf-quote-tr">
              <span className="pf-quote-lang pf-mono">Español · Spanish</span>
              <span lang="es" className="pf-quote-es">{quote.es}</span>
            </span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
