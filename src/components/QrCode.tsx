import { useEffect, useRef, useState } from 'react';

/**
 * 二维码（纯前端生成，不依赖外部服务）
 * 说明：使用 qrcode 的浏览器构建，离线可用。
 */
export function QrCode({ text, size = 168, caption }: { text: string; size?: number; caption?: string }) {
  const [svg, setSvg] = useState<string>('');
  const [failed, setFailed] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then(async (mod) => {
        const QR = (mod as any).default ?? mod;
        const out = await QR.toString(text, {
          type: 'svg',
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f0b16', light: '#f6ead2' },
          width: size,
        });
        if (alive) setSvg(out);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [text, size]);

  return (
    <div style={{ textAlign: 'center' }}>
      <div
        ref={hostRef}
        style={{
          width: size,
          maxWidth: '100%',
          aspectRatio: '1',
          margin: '0 auto',
          borderRadius: 12,
          padding: 8,
          background: '#f6ead2',
          boxShadow: '0 12px 30px -18px rgba(0,0,0,.9)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {svg ? (
          <div className="qr-art" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <span style={{ color: '#4a3f5c', fontSize: 12 }}>{failed ? '二维码生成失败' : '生成中…'}</span>
        )}
      </div>
      {caption && (
        <div className="tiny dim" style={{ marginTop: 8, wordBreak: 'break-all' }}>
          {caption}
        </div>
      )}
    </div>
  );
}
