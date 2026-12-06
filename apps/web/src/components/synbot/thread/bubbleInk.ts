// FILE: bubbleInk.ts
// Purpose: The text color on a user bubble filled with the bot's accent: white, as in a
//          messaging app, unless white falls under 3:1 on that color (a yellow, an orange, a
//          light green); then a near-black ink.
// Layer: SynBot thread UI (pure)
// Exports: bubbleInk

const WHITE = "#ffffff";
const INK = "#111111";

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** The text color for a bubble of `hex` (`#rrggbb`); white for anything else. */
export function bubbleInk(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/iu.exec(hex.trim());
  if (!match?.[1]) return WHITE;
  const value = Number.parseInt(match[1], 16);
  const luminance =
    0.2126 * channel((value >> 16) & 0xff) +
    0.7152 * channel((value >> 8) & 0xff) +
    0.0722 * channel(value & 0xff);
  return 1.05 / (luminance + 0.05) >= 3 ? WHITE : INK;
}
