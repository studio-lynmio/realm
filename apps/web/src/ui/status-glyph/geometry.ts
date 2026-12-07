/**
 * Generates an SVG path for a clockwise circular pie sector starting at 12 o'clock.
 */
export function describePieSectorPath(
  cx: number,
  cy: number,
  r: number,
  progress: number,
): string {
  if (progress <= 0 || r <= 0) {
    return "";
  }
  if (progress >= 1) {
    return [
      `M ${cx} ${cy - r}`,
      `A ${r} ${r} 0 1 1 ${cx} ${cy + r}`,
      `A ${r} ${r} 0 1 1 ${cx} ${cy - r}`,
      "Z",
    ].join(" ");
  }

  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + progress * Math.PI * 2;
  const endX = Number((cx + r * Math.cos(endAngle)).toFixed(3));
  const endY = Number((cy + r * Math.sin(endAngle)).toFixed(3));
  const largeArcFlag = progress > 0.5 ? 1 : 0;

  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArcFlag} 1 ${endX} ${endY} Z`;
}
