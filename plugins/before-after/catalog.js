const devices = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900 },
  { id: "ipad-air-11", label: "iPad / iPad Air 11″", width: 820, height: 1180 },
  { id: "iphone-16", label: "iPhone 16", width: 393, height: 852 },
  { id: "iphone-se", label: "iPhone SE", width: 375, height: 667 },
  { id: "pixel-10", label: "Pixel 10", width: 412, height: 924 },
  { id: "mobile", label: "Smartphone", width: 390, height: 844 },
];

const zooms = [
  { id: "fit", label: "Fit" },
  { id: "width", label: "Fit width" },
  { id: "50", label: "50%" },
  { id: "100", label: "100%" },
  { id: "150", label: "150%" },
];

function deviceFor(pair) {
  if (pair.preset) return devices.find((device) => device.id === pair.preset);
  const size = pair.viewportSize;
  const label = pair.viewport.match(/^\s*(\d+)\s*[×x]\s*(\d+)\s*$/i);
  const width = size?.width ?? (label ? Number(label[1]) : pair.width);
  const height = size?.height ?? (label ? Number(label[2]) : pair.height);
  return devices.find((device) => device.width === width && device.height === height);
}

function viewKey(pair) {
  return deviceFor(pair)?.id || "viewport:" + pair.viewport.trim().toLowerCase().replace(/×/g, "x").replace(/\s+/g, " ");
}

function viewOptions(reviews) {
  const options = new Map(devices.map((preset) => [
    preset.id,
    { id: preset.id, label: preset.label + " · " + preset.width + "×" + preset.height },
  ]));
  for (const { comparisons } of reviews) {
    for (const pair of comparisons) {
      const id = viewKey(pair);
      if (!options.has(id)) options.set(id, { id, label: pair.viewport });
    }
  }
  return [{ id: "all", label: "All devices" }, ...options.values()];
}

function matchesDevice(pair, device) {
  return device === "all" || viewKey(pair) === device;
}

function imageDimensions(pair) {
  const dimensions = pair.width + "×" + pair.height;
  const label = pair.viewport.toLowerCase().replace(/\s+/g, "").replace(/x/g, "×");
  return label === dimensions ? "" : dimensions + " PNG";
}

function pillLabel(reviews) {
  const pairs = reviews.flatMap((review) => review.comparisons);
  if (!pairs.length) return undefined;
  const active = pairs.filter((pair) => !pair.archived).length;
  return active
    ? "Before & After · " + active + (active === 1 ? " comparison" : " comparisons")
    : "Before & After · " + pairs.length + " archived";
}

module.exports = { devices, zooms, matchesDevice, viewOptions, imageDimensions, pillLabel };
