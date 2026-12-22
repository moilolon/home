import Link from 'next/link';
import { Bento } from '@/components/bento';
import { Card } from '@/components/card';
import { Controls } from '@/components/controls';
import { GitHubMark } from '@/components/github-mark';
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
          <GitHubMark />
        </a>
      </footer>
    </>
  );
}
