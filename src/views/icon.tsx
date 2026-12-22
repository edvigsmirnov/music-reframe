// One drawn icon set on a 24 by 24 grid. An icon takes the text colour and grows with the text size around it.

const HEART_SHAPE =
  "M12 20.4C7 16.7 3 13.1 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.6 1-1.6 2.6-2.6 4.4-2.6C18.9 4.2 21 6.2 21 8.9c0 4.2-4 7.8-9 11.5z";
const NEXT = (
  <>
    <path class="solid" d="M5 5.6v12.8a1 1 0 0 0 1.56.83l9.4-6.4a1 1 0 0 0 0-1.66l-9.4-6.4A1 1 0 0 0 5 5.6z" />
    <rect class="solid" x="17" y="4.8" width="2.6" height="14.4" rx="1.1" />
  </>
);
const SPEAKER = (
  <path
    class="solid"
    d="M4 9.2v5.6a.8.8 0 0 0 .8.8h2.7l3.6 3.1a.8.8 0 0 0 1.3-.6V5.9a.8.8 0 0 0-1.3-.6L7.5 8.4H4.8a.8.8 0 0 0-.8.8z"
  />
);

const ICONS = {
  play: (
    <>
      <path class="solid" d="M7.5 4.9v14.2a1 1 0 0 0 1.53.85l11.2-7.1a1 1 0 0 0 0-1.7L9.03 4.05A1 1 0 0 0 7.5 4.9z" />
    </>
  ),
  pause: (
    <>
      <rect class="solid" x="6" y="4.6" width="4.2" height="14.8" rx="1.3" />
      <rect class="solid" x="13.8" y="4.6" width="4.2" height="14.8" rx="1.3" />
    </>
  ),
  next: NEXT,
  previous: (
    <>
      <g transform="matrix(-1 0 0 1 24 0)">{NEXT}</g>
    </>
  ),
  sound: (
    <>
      {SPEAKER}
      <path d="M15.6 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.7 7.7 0 0 1 0 10.8" />
    </>
  ),
  muted: (
    <>
      {SPEAKER}
      <path d="m16 9.6 4.8 4.8M20.8 9.6 16 14.4" />
    </>
  ),
  rows: (
    <>
      <path d="M4 6.5h16M4 12h16M4 17.5h16" />
    </>
  ),
  more: (
    <>
      <circle class="solid" cx="5.5" cy="12" r="1.7" />
      <circle class="solid" cx="12" cy="12" r="1.7" />
      <circle class="solid" cx="18.5" cy="12" r="1.7" />
    </>
  ),
  left: (
    <>
      <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />
    </>
  ),
  right: (
    <>
      <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
    </>
  ),
  up: (
    <>
      <path d="m5.5 15 6.5-6.5 6.5 6.5" />
    </>
  ),
  down: (
    <>
      <path d="m5.5 9 6.5 6.5 6.5-6.5" />
    </>
  ),
  expand: (
    <>
      <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />
    </>
  ),
  order: (
    <>
      <path d="M8 4.5v15M4.5 16 8 19.5 11.5 16M16 19.5v-15M12.5 8 16 4.5 19.5 8" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12M18 6 6 18" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h7M17 7h3M4 17h3M13 17h7" />
      <circle cx="14" cy="7" r="2.7" />
      <circle cx="10" cy="17" r="2.7" />
    </>
  ),
  heart: (
    <>
      <path class="full" d={HEART_SHAPE} />
      <path d={HEART_SHAPE} />
    </>
  ),
  check: (
    <>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </>
  ),
};
export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <span class={`sign sign-${name}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICONS[name]}
      </svg>
    </span>
  );
}
