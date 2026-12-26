import type { ReactNode } from 'react';
import { Card } from '@/components/card';
import { Text } from '@/components/text';
import { CARD_TEXTS, type DescribedId, type SiteCardData } from '@/lib/cards';

// The drawing on top of each card that has texts (src/lib/cards.ts)
const DRAWINGS: Record<DescribedId, ReactNode> = {
  portfolio: (
    <div className="art portfolio" aria-hidden="true">
      <span className="bar w60" /><span className="bar w90" /><span className="bar w40" />
      <span className="chips"><i /><i /><i /><i /></span>
    </div>
  ),
  dashboard: (
    <div className="art chart" aria-hidden="true">
      <svg viewBox="0 0 200 90" preserveAspectRatio="none">
        <path className="area" d="M0 70H30V58H62V64H96V40H128V46H160V22H200V90H0Z" />
        <path className="line" d="M0 70H30V58H62V64H96V40H128V46H160V22H200" />
      </svg>
    </div>
  ),
};

// The card of a site: its drawing, its address, its name and a line of text. With no drawing it is
// not `tall`: the room would be empty.
export function SiteCard({ href, address, name, described }: SiteCardData) {
  const texts = described && CARD_TEXTS[described];
  return (
    <Card className={described ? 'half tall' : 'half'} href={href}>
      {described && DRAWINGS[described]}
      <div className="body">
        <span className="kicker">{address}</span>
        <h2>{texts ? <Text id={texts.title} /> : name}</h2>
        {texts && <p><Text id={texts.text} /></p>}
      </div>
      <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 17 17 7M9 7h8v8" />
      </svg>
    </Card>
  );
}
