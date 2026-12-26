import { Bento } from '@/components/bento';
import { Frame } from '@/components/frame';
import { GitHubMark } from '@/components/github-mark';
import { SiteCard } from '@/components/site-card';
import { Year } from '@/components/year';
import { siteCards } from '@/lib/cards';

export default function Home() {
  return (
    <Frame>
      <main>
        <section className="hero">
          <h1 aria-label="moilolon">
            <span className="at">~/</span><em>moilolon</em><span className="caret" />
          </h1>
        </section>

        {/* A new site is not written here: its entry in SITES (public/nav.js) gives it a card.
            What goes before that, and its texts and drawing: CLAUDE.md, "Adding a site". */}
        <Bento>
          {siteCards().map((card) => <SiteCard key={card.href} {...card} />)}
        </Bento>
      </main>

      <footer>
        <span>© <Year /> Moisés López López</span>
        <a className="github" href="https://github.com/moilolon" aria-label="GitHub" title="GitHub">
          <GitHubMark />
        </a>
      </footer>
    </Frame>
  );
}
