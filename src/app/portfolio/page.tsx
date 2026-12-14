import { HashNav } from '@/components/portfolio/hash-nav';
import { About, Contact, Experience, Hero, Projects, Quote, Skills } from '@/components/portfolio/sections';

export default function PortfolioPage() {
  return (
    <>
      <Hero />
      <About />
      <Experience />
      <Projects />
      <Skills />
      <Contact />
      <Quote />
      <HashNav />
    </>
  );
}
