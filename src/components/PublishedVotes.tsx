import type { PublishedVote } from '../lib/api';

function roundTitle(vote: PublishedVote) {
  return `第 ${vote.day} 天 · ${vote.kind === 'sheriff' ? '警长竞选' : '放逐投票'} · 第 ${vote.round} 轮`;
}

function Ballots({ vote }: { vote: PublishedVote }) {
  const entries = Object.entries(vote.ballots);
  return <>
    <p>{vote.result.counts.filter((item) => item.votes > 0).map((item) => `${item.seat} 号 ${item.votes} 票`).join('、') || '无有效票'} · 弃票 {vote.result.abstain}</p>
    {entries.length > 0 ? <ul className="director-list">{entries.map(([seat, target]) =>
      <li key={seat}>{seat} 号{target == null ? '弃票' : `投给 ${target} 号`}{target != null && Number(seat) === vote.sheriffSeat ? '（警长 1.5 票）' : ''}</li>
    )}</ul> : <p>本轮无人提交选票</p>}
  </>;
}

export default function PublishedVotes({ votes }: { votes?: PublishedVote[] }) {
  if (!votes?.length) return null;
  const latest = votes[votes.length - 1];
  return <section className="panel" aria-label="已公布票型">
    <h2 className="h3">最近公布 · {roundTitle(latest)}</h2>
    <Ballots vote={latest} />
    {votes.slice(0, -1).reverse().map((vote) => <details key={`${vote.day}:${vote.kind}:${vote.round}`}>
      <summary>{roundTitle(vote)}</summary>
      <Ballots vote={vote} />
    </details>)}
  </section>;
}
