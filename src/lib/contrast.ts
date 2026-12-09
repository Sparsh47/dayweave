// Keep the user's hue while meeting the text contrast target on each theme surface.
type RGB = [number, number, number];
const rgb = (hex: string): RGB =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
function luminance(channels: RGB) {
  const [r, g, b] = channels.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: number, b: number) =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export function accentColors(preference: string, theme: string) {
  const backgrounds: Record<string, string> = {
    light: "#f0f2e9",
    paper: "#ece7d9",
    dark: "#29312c",
    dim: "#3b443d",
    contrast: "#f0f2e8",
  };
  const bg = luminance(rgb(backgrounds[theme] || backgrounds.light));
  const input = rgb(preference);
  const target = bg > 0.18 ? 0 : 255;
  let color = input;
  for (let i = 1; i <= 20 && ratio(luminance(color), bg) < 4.75; i++) {
    color = input.map((channel) =>
      Math.round(channel + ((target - channel) * i) / 20),
    ) as RGB;
  }
  const l = luminance(color);
  return {
    accent: "#" + color.map((n) => n.toString(16).padStart(2, "0")).join(""),
    onAccent: ratio(l, 1) >= 4.5 ? "#ffffff" : "#101610",
  };
}
