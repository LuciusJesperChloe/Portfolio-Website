// LUAI's own matching file (packages/engine/src/match.ts), with only the type notes removed.
function rangePass(kind, p, q, tol) {
  if (kind == "within") return Math.abs(p - q) <= tol;
  if (kind == "opposite") return Math.abs(p + q) <= tol;
  return Math.abs(p - q) <= Math.max(Math.abs(p), Math.abs(q)) * tol / 100;
}
function windowOf(kind, p, tol) {
  if (tol !== tol) return null;
  let lo, hi;
  if (kind == "within" || kind == "opposite") {
    if (tol < 0) return null;
    if (kind == "within") {
      lo = p - tol;
      hi = p + tol;
    } else {
      lo = -p - tol;
      hi = -p + tol;
    }
  } else {
    const r = tol / 100;
    if (tol < 0) {
      lo = p;
      hi = p;
    } else if (r >= 1) return [-Infinity, Infinity];
    else if (p > 0) {
      lo = p * (1 - r);
      hi = p / (1 - r);
    } else if (p < 0) {
      lo = p / (1 - r);
      hi = p * (1 - r);
    } else {
      lo = 0;
      hi = 0;
    }
  }
  const e = 1e-9 * (1 + Math.abs(lo) + Math.abs(hi));
  return [lo - e, hi + e];
}
class KeyTable {
  constructor(m, n) {
    this.m = m;
    let cap = 16;
    while (cap < n * 2) cap <<= 1;
    this.mask = cap - 1;
    this.keys = new Int32Array(cap * m);
    this.ids = new Int32Array(cap).fill(-1);
  }
  m;
  keys;
  ids;
  mask;
  size = 0;
  slot(key) {
    let h = 2166136261;
    for (let q = 0; q < this.m; q++) h = Math.imul(h ^ key[q], 16777619);
    h ^= h >>> 15;
    h = Math.imul(h, 739982445);
    h ^= h >>> 12;
    for (let s = h & this.mask; ; s = s + 1 & this.mask) {
      if (this.ids[s] < 0) return s;
      const o = s * this.m;
      let q = 0;
      while (q < this.m && this.keys[o + q] === key[q]) q++;
      if (q == this.m) return s;
    }
  }
  add(key) {
    const s = this.slot(key);
    if (this.ids[s] < 0) {
      this.ids[s] = this.size++;
      this.keys.set(key, s * this.m);
    }
    return this.ids[s];
  }
  find(key) {
    return this.ids[this.slot(key)];
  }
}
const EMPTY = new Int32Array(0);
function buildCandidateIndex(spec) {
  const { eq, range, fb } = spec, nb = fb.length, m = eq.length;
  const dicts = eq.map(() => /* @__PURE__ */ new Map()), groupB = new Int32Array(nb);
  let groups = 1, groupOfA = () => 0;
  if (m == 1) {
    const D = dicts[0], b = eq[0].b, a = eq[0].a;
    for (let k = 0; k < nb; k++) {
      const v = b[fb[k]];
      let c = D.get(v);
      if (c === void 0) D.set(v, c = D.size);
      groupB[k] = c;
    }
    groups = D.size;
    groupOfA = (i) => D.get(a[i]) ?? -1;
  } else if (m > 1) {
    const T = new KeyTable(m, nb), key = new Int32Array(m);
    for (let k = 0; k < nb; k++) {
      for (let q = 0; q < m; q++) {
        const D = dicts[q], v = eq[q].b[fb[k]];
        let c = D.get(v);
        if (c === void 0) D.set(v, c = D.size);
        key[q] = c;
      }
      groupB[k] = T.add(key);
    }
    groups = T.size;
    groupOfA = (i) => {
      for (let q = 0; q < m; q++) {
        const c = dicts[q].get(eq[q].a[i]);
        if (c === void 0) return -1;
        key[q] = c;
      }
      return T.find(key);
    };
  }
  const start = new Int32Array(groups + 1);
  for (let k = 0; k < nb; k++) start[groupB[k] + 1]++;
  for (let g = 0; g < groups; g++) start[g + 1] += start[g];
  const fill = start.slice(0, groups), rows = new Int32Array(nb), posOf = new Int32Array(nb);
  for (let k = 0; k < nb; k++) {
    const p = fill[groupB[k]]++;
    rows[p] = fb[k];
    posOf[p] = k;
  }
  if (!range) {
    const views = new Array(groups);
    return {
      of: (i) => {
        const g = groupOfA(i);
        return g < 0 ? EMPTY : views[g] ??= rows.subarray(start[g], start[g + 1]);
      }
    };
  }
  const { kind, tol } = range, vals = new Float64Array(nb), pos = new Int32Array(nb), vStart = new Int32Array(groups + 1), odd = [];
  let n = 0;
  for (let g = 0; g < groups; g++) {
    vStart[g] = n;
    for (let p = start[g]; p < start[g + 1]; p++) {
      const v = range.b[rows[p]];
      if (v == null || v !== v) continue;
      if (Number.isFinite(v)) {
        vals[n] = v;
        pos[n++] = posOf[p];
      } else (odd[g] ??= []).push(posOf[p]);
    }
    const s = vStart[g];
    if (n - s > 1) {
      const idx = Array.from({ length: n - s }, (_, x) => s + x).sort((x, y) => vals[x] - vals[y] || pos[x] - pos[y]);
      const v2 = idx.map((x) => vals[x]), p2 = idx.map((x) => pos[x]);
      vals.set(v2, s);
      pos.set(p2, s);
    }
  }
  vStart[groups] = n;
  return {
    of: (i) => {
      const g = groupOfA(i), p = range.a[i];
      if (g < 0 || p == null) return EMPTY;
      const hits = [], w = Number.isFinite(p) ? windowOf(kind, p, tol) : [-Infinity, Infinity];
      if (w) {
        let lo = vStart[g], hi = vStart[g + 1];
        while (lo < hi) {
          const mid = lo + hi >> 1;
          if (vals[mid] < w[0]) lo = mid + 1;
          else hi = mid;
        }
        for (let x = lo; x < vStart[g + 1] && vals[x] <= w[1]; x++)
          if (rangePass(kind, p, vals[x], tol)) hits.push(pos[x]);
      }
      for (const k of odd[g] ?? []) if (rangePass(kind, p, range.b[fb[k]], tol)) hits.push(k);
      if (!hits.length) return EMPTY;
      hits.sort((x, y) => x - y);
      const out = new Int32Array(hits.length);
      for (let x = 0; x < hits.length; x++) out[x] = fb[hits[x]];
      return out;
    }
  };
}
export {
  buildCandidateIndex,
  rangePass
};
