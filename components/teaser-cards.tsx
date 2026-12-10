'use client';

const teasers = [
  { number: '02', title: 'Quiz Game', kind: 'TRIVIA · TEAM PLAY', symbol: '?', tone: 'quiz' },
  { number: '03', title: 'Drawing Battle', kind: 'CREATIVE · QUICK', symbol: '✎', tone: 'draw' },
  { number: '04', title: 'This or That', kind: 'ICEBREAKER · CHOICES', symbol: '↔', tone: 'choice' }
];

export function TeaserCards() {
  return (
    <section className="gp-teasers" aria-label="More games coming soon">
      <div className="gp-section-kicker">MORE WAYS TO PLAY</div>
      <div className="gp-teaser-grid">
        {teasers.map((item) => (
          <article className="gp-teaser" key={item.number} aria-disabled="true">
            <div className={'gp-teaser-art ' + item.tone}>
              <span>{item.symbol}</span>
              <b>COMING SOON</b>
            </div>
            <div className="gp-teaser-copy">
              <small>{item.kind}</small>
              <h3>{item.title}</h3>
              <span>IN DEVELOPMENT</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
