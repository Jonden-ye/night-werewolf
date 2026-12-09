import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, readToken, recentRoom } from '../lib/api';

export default function ResumeRoom({ roomCode }: { roomCode?: string }) {
  const code = roomCode || recentRoom();
  const token = code?.length === 6 ? readToken(code) : null;
  const [room, setRoom] = useState<{ code: string; label: string } | null>(null);
  useEffect(() => {
    if (!code || !token) return;
    let active = true;
    api.getRoom(code, token).then(({ view }) => {
      if (active && view.me) setRoom({ code, label: view.isJudge ? '法官' : `${view.me.seat} 号` });
    }).catch(() => { if (active) setRoom(null); });
    return () => { active = false; };
  }, [code, token]);
  if (!room || room.code !== code || !token) return null;
  return <Link className="btn btn-gold btn-block btn-lg" to={`/room/${code}`}>
    继续房间 {code} · {room.label}
  </Link>;
}
