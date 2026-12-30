function path(value) {
  if (!value || value.length > 512 || !/\.png$/i.test(value) || /[:\\\x00-\x1f]/.test(value)) return false;
  return value.split("/").every(part => part && part !== "." && part !== "..");
}

// A deliberately small line format. Never interpret arbitrary YAML or URLs.
function parse(code) {
  if (code.length > 12000) return null;
  const pairs = [];
  for (const line of code.split("\n")) {
    if (!line.trim()) continue;
    const fields = /^\s*(-\s+)?(before|after|viewport):\s*(.+?)\s*$/.exec(line);
    if (!fields) return null;
    const [, start, field, raw] = fields;
    if (start || !pairs.length) {
      if (pairs.length === 8) return null;
      pairs.push({});
    }
    const pair = pairs[pairs.length - 1];
    const value = raw.replace(/^(["'])(.*)\1$/, "$2").trim();
    if (pair[field] || !value || (field === "viewport" ? value.length > 80 : !path(value))) return null;
    pair[field] = value;
  }
  if (!pairs.length || pairs.some(pair => !pair.before || !pair.after || pair.before === pair.after)) return null;
  return pairs;
}

function fit(pair, width, height, zoom = 1) {
  const scale = Math.min(width / pair.width, height / pair.height, 1) * zoom;
  return { width: pair.width * scale, height: pair.height * scale };
}

/**
 * Group adjacent captures into rows, giving wider screenshots more room.
 * @template {{width: number, height: number}} T
 * @param {T[]} pairs
 * @param {number} width
 */
function rows(pairs, width) {
  const columns = width < 440 ? 2 : 3;
  const result = [];
  for (let i = 0; i < pairs.length; i += columns) {
    const group = pairs.slice(i, i + columns);
    const weights = group.map(pair => Math.max(0.46, Math.min(2, pair.width / pair.height)));
    const total = weights.reduce((sum, value) => sum + value, 0);
    const height = Math.min(330, Math.round((width - 4 * (group.length - 1)) / total));
    result.push({ height, tiles: group.map((pair, index) => ({ pair, weight: weights[index] })) });
  }
  return result;
}

module.exports = { parse, fit, rows };
