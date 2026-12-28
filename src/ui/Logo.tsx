/** A conversation that contains a floor plan. The quarter circle is how a door is drawn on a plan. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path d="M8 5h32a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H19L9 44v-9H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" />
      <path d="M25 5v9M25 24v11M5 21h12M33 21h10" />
      <path className="door" d="M25 14a10 10 0 0 1 10 10H25" />
    </svg>
  );
}
