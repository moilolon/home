import Link from 'next/link';
import { Bento } from '@/components/bento';
import { Card } from '@/components/card';
import { Controls } from '@/components/controls';
import { Text } from '@/components/text';
import { Year } from '@/components/year';

export default function Home() {
  return (
    <>
      <div className="backdrop" aria-hidden="true">
        <span className="glow one" /><span className="glow two" /><span className="mesh" />
      </div>

      <header className="top">
        {/* The site switcher shared with the other sites: public/nav.js. */}
        <moilolon-nav current="home"><Link href="/">moilolon</Link></moilolon-nav>
        <Controls />
      </header>

      <main>
        <section className="hero">
          <h1 aria-label="moilolon">
            <span className="at">~/</span><em>moilolon</em><span className="caret" />
          </h1>
        </section>

        {/* A new site is a new card here, its texts in src/lib/strings.ts and its entry in
            public/nav.js. */}
        <Bento>
          <Card className="half tall" href="https://portfolio.moilolon.com">
            <div className="art portfolio" aria-hidden="true">
              <span className="bar w60" /><span className="bar w90" /><span className="bar w40" />
              <span className="chips"><i /><i /><i /><i /></span>
            </div>
            <div className="body">
              <span className="kicker">portfolio.moilolon.com</span>
              <h2><Text id="portfolio.title" /></h2>
              <p><Text id="portfolio.text" /></p>
            </div>
            <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" />
            </svg>
          </Card>

          <Card className="half tall" href="https://dashboard.moilolon.com">
            <div className="art chart" aria-hidden="true">
              <svg viewBox="0 0 200 90" preserveAspectRatio="none">
                <path className="area" d="M0 70H30V58H62V64H96V40H128V46H160V22H200V90H0Z" />
                <path className="line" d="M0 70H30V58H62V64H96V40H128V46H160V22H200" />
              </svg>
            </div>
            <div className="body">
              <span className="kicker">dashboard.moilolon.com</span>
              <h2><Text id="dashboards.title" /></h2>
              <p><Text id="dashboards.text" /></p>
            </div>
            <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" />
            </svg>
          </Card>
        </Bento>
      </main>

      <footer>
        <span>© <Year /> Moisés López López</span>
        <a className="github" href="https://github.com/moilolon" aria-label="GitHub" title="GitHub">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 2a10 10 0 0 0-3.2 19.500c.5.100.700-.200.700-.500v-1.800c-2.800.600-3.400-1.200-3.400-1.200-.400-1.100-1.100-1.500-1.100-1.500-.900-.600.100-.600.100-.600 1 .100 1.500 1 1.500 1 .900 1.500 2.400 1.100 3 .800.100-.600.300-1.100.600-1.300-2.200-.300-4.600-1.100-4.600-5a3.900 3.900 0 0 1 1-2.700 3.600 3.600 0 0 1 .100-2.600s.800-.300 2.800 1a9.500 9.500 0 0 1 5 0c1.900-1.300 2.700-1 2.700-1a3.600 3.600 0 0 1 .100 2.600 3.900 3.900 0 0 1 1 2.700c0 3.900-2.300 4.700-4.600 5 .400.300.700.900.700 1.900V21c0 .300.200.600.700.500A10 10 0 0 0 12 2Z"
            />
          </svg>
        </a>
      </footer>
    </>
  );
}
