type SlotPicture = Readonly<{ src: string; alt: string }>;
type SlotFrame = Readonly<{ timeNs: number; solid: SlotPicture; slotted: SlotPicture }>;
type TimeTick = Readonly<{ step: number; label: string }>;

export const FRAME_WIDTH = 900;
export const FRAME_HEIGHT = 470;
export const DEFAULT_STEP = 3;
const PICTURE_PATH = '/assets/images/projects/trace-slot';
const NS_PER_US = 1000;

const BEFORE_CHANGE = {
  solidAlt: 'Solid plane: almost no return current yet',
  slottedAlt: 'Slotted plane: almost no return current yet',
};
const CHANGING = {
  solidAlt: 'Solid plane: return current concentrated under the trace',
  slottedAlt: 'Slotted plane: return current running around both ends of the slot',
};
const SPREADING = {
  solidAlt: 'Solid plane: return current spreading out from the trace',
  slottedAlt: 'Slotted plane: return current around the slot, starting to spread out',
};
const SETTLED = {
  solidAlt: 'Solid plane: return current spread across most of the plane',
  slottedAlt: 'Slotted plane: return current spread across most of the plane, still going around the slot',
};

export const SLOT_FRAMES: readonly SlotFrame[] = [
  { timeNs: -5, ...BEFORE_CHANGE },
  { timeNs: 12, ...CHANGING },
  { timeNs: 33, ...CHANGING },
  { timeNs: 43, ...CHANGING },
  { timeNs: 90, ...CHANGING },
  { timeNs: 190, ...CHANGING },
  { timeNs: 391, ...SPREADING },
  { timeNs: 694, ...SPREADING },
  { timeNs: 1196, ...SETTLED },
  { timeNs: 1899, ...SETTLED },
].map(({ timeNs, solidAlt, slottedAlt }, step) => ({
  timeNs,
  solid: { src: `${PICTURE_PATH}/solid-${step}.webp`, alt: solidAlt },
  slotted: { src: `${PICTURE_PATH}/slotted-${step}.webp`, alt: slottedAlt },
}));

export const TIME_TICKS: readonly TimeTick[] = [
  { step: 0, label: '0' },
  { step: 3, label: '43 ns' },
  { step: 5, label: '190 ns' },
  { step: 7, label: '0.7 µs' },
  { step: 9, label: '1.9 µs' },
];

export function formatTime(timeNs: number): string {
  if (timeNs < 0) return 'just before';
  if (timeNs < NS_PER_US) return `${timeNs} ns`;
  return `${(timeNs / NS_PER_US).toFixed(1)} µs`;
}
