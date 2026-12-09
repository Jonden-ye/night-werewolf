declare module 'qrcode' {
  export interface QRCodeToSvgOptions {
    margin?: number;
    width?: number;
    color?: { dark?: string; light?: string };
    errorCorrectionLevel?: 'low' | 'medium' | 'quartile' | 'high' | string;
  }
  export function toString(text: string, options?: QRCodeToSvgOptions): Promise<string>;
  export function toDataURL(text: string, options?: QRCodeToSvgOptions): Promise<string>;
  export function toCanvas(canvas: unknown, text: string, options?: QRCodeToSvgOptions): Promise<void>;
  const QRCode: {
    toString: typeof toString;
    toDataURL: typeof toDataURL;
    toCanvas: typeof toCanvas;
  };
  export default QRCode;
}
