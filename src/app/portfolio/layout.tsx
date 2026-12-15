import type { Metadata, Viewport } from 'next';
import { site } from '@/content/profile';
import { frauncesItalic } from '@/components/portfolio/fonts';
import { WORLD_HASHES } from '@/components/portfolio/data';
import { PaperDocument, RememberPortfolio } from '@/components/portfolio/landing/mode-link';
import { Cameo } from '@/components/portfolio/cameo/cameo';
import { SiteHeader } from '@/components/portfolio/site-header';
import { SiteFooter } from '@/components/portfolio/sections';
import '@/components/portfolio/css/tokens.css';
import '@/components/portfolio/css/base.css';
import '@/components/portfolio/css/header.css';
import '@/components/portfolio/css/hero.css';
import '@/components/portfolio/css/about.css';
import '@/components/portfolio/css/experience.css';
import '@/components/portfolio/css/projects.css';
import '@/components/portfolio/css/skills.css';
import '@/components/portfolio/css/contact.css';
import '@/components/portfolio/css/quote.css';
import '@/components/portfolio/css/footer.css';
import '@/components/portfolio/css/cameo.css';

export const metadata: Metadata = {
  title: `Portfolio | ${site.title}`,
  description: site.description,
  alternates: { canonical: '/portfolio' },
};

export const viewport: Viewport = {
  themeColor: '#0e1110',
  colorScheme: 'dark',
};

export default function PortfolioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`pf-root ${frauncesItalic.variable}`} style={{ colorScheme: 'dark' }}>
      <a href="#main" className="pf-skip">
        Skip to content
      </a>
        <SiteHeader name={site.name} worldHashes={WORLD_HASHES} />
        <main id="main" tabIndex={-1} data-noflash className="pf-main-region">
          {children}
        </main>
        <SiteFooter />
      <Cameo />
      <PaperDocument />
      <RememberPortfolio />
    </div>
  );
}
