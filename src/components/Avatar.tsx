// Generated avatar: initials on a gradient that is stable per name.
function initials(s: string) {
  return s.replace(/^@/, '').slice(0, 2).toUpperCase();
}

/** Stable pastel gradient per name, so the same person always gets the same avatar colour. */
function hue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const h = hue(name);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(135deg, hsl(${h} 85% 72%), hsl(${(h + 40) % 360} 80% 60%))` }} aria-hidden>
      {initials(name)}
    </span>
  );
}
