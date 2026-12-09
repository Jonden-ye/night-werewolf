import { ENDING_ART } from '../lib/werewolfArt';
export { CARD_BACK, ROLE_ART } from '../lib/werewolfArt';

export function VictoryScene({ winner, reason }: { winner: 'good' | 'wolf'; reason: string | null }) {
  return (
    <section className={`victory-scene victory-${winner}`} aria-label="本局结果">
      <img src={ENDING_ART[winner]} alt="" />
      <div className="victory-copy">
        <p>本局结束</p>
        <h2>{winner === 'good' ? '好人阵营胜利' : '狼人阵营胜利'}</h2>
        {reason && <p>{reason}</p>}
      </div>
    </section>
  );
}
