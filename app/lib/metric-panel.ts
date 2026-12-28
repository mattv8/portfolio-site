interface MetricPanelMeasurement {
  gridTop: number;
  viewportWidth: number;
  viewportHeight: number;
  isMobile: boolean;
}

export function metricPanelDimensions({ gridTop, viewportWidth, viewportHeight, isMobile }: MetricPanelMeasurement) {
  const inset = isMobile ? 10 : 24;
  const available = Math.max(320, viewportHeight - 2 * inset);
  return {
    top: inset - gridTop,
    width: isMobile ? '100%' : Math.min(880, viewportWidth - 2 * inset),
    height: isMobile ? available : Math.min(860, available),
  };
}
