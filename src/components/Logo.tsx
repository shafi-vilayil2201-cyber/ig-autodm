import { MessageCircleHeart } from 'lucide-react';

/** The Rizzbox mark: a glossy gradient tile with a chat bubble. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <span className="logo-mark" style={{ width: size, height: size, borderRadius: size * 0.32 }} aria-hidden>
      <MessageCircleHeart size={size * 0.55} strokeWidth={2.2} />
    </span>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <LogoMark size={34} />
      rizzbox
    </span>
  );
}
