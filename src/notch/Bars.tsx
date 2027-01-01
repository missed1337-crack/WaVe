export function Bars({ playing }: { playing: boolean }) {
  return (
    <span className="bars" data-playing={playing} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
