// Token Radar: the model behind the board.
//
// One sealed snapshot in, one ranked board out. Every number on the board
// comes from the snapshot's own figures for that protocol — its TVL, its
// seven-day TVL change, and how long it has been listed with no token on
// record. No protocol name is ever special-cased: the same function scores
// every row, and the board is every candidate the rule keeps, ranked by
// the value that function gives.
//
// A candidate is a protocol that records no token at all (both gecko_id and
// symbol are null) and is not a wrapped, staked or bridged product of a
// protocol whose token already trades. The rule, from the snapshot fields
// alone:
//   - category is not Bridge, Canonical Bridge, Liquid Staking, Liquid
//     Restaking, Restaked BTC or CEX;
//   - the name does not end in a version suffix (a space followed by a
//     version number, with or without a leading V — "V2", "2.0", "0");
//   - the name carries no whole word wrapped, staked or staking;
//   - the name does not start with an exchange name (Binance, Coinbase,
//     Bybit, Kraken, Bitget, OKX, Bitfinex, Gemini).
// The snapshot's watchlist is the floor: every watchlist slug is on the
// board. The board also carries every other candidate, so the early rows
// the radar exists to find are all here, not just the watchlist.
//
// Implied value, for one protocol:
//
//   growth   = clamp(change_7d, -50, +200) per cent; missing change scores 0
//   age      = (as_of - listed_at) in years, 365.25 days to the year;
//              a missing listing date scores 1 year, the neutral middle
//   multiple = 0.35 * (1 + growth / 200) * (0.85 + 0.15 * min(age, 6) / 6)
//   multiple is clamped to [0.10, 1.25]
//   implied  = round(tvl_usd * multiple), at least $1
//
// A protocol that already trades is never ranked: it is set aside with its
// market cap, in the "Already trading" panel, so the board never mixes a
// market price with a model's estimate.
//
// Language matters: the snapshot is DefiLlama's record, not proof. A row
// says a protocol "records no token", never that it has none. And no
// airdrop is ever guaranteed: the farm plan is a way to use a protocol
// that may one day issue a token, not a promise that it will.

/** One protocol as the sealed snapshot records it: exactly ten fields. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole sealed snapshot. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated on the dashboard so a reader can check them. */
export interface ModelConstants {
  base_multiple: number;
  growth_floor: number;
  growth_cap: number;
  maturity_base: number;
  maturity_weight: number;
  maturity_years: number;
  multiple_floor: number;
  multiple_cap: number;
  neutral_age_years: number;
  days_per_year: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.35,
  growth_floor: -50,
  growth_cap: 200,
  maturity_base: 0.85,
  maturity_weight: 0.15,
  maturity_years: 6,
  multiple_floor: 0.1,
  multiple_cap: 1.25,
  neutral_age_years: 1,
  days_per_year: 365.25,
};

/** The model's version label, shown on the dashboard. */
export const MODEL_VERSION = 'radar-2';

/** How many already-trading protocols the dashboard's live panel carries. */
export const LIVE_ROWS = 24;

const DAY_MS = 86_400_000;

/** Categories that mark a wrapped, staked or bridged product, never a launch of its own. */
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** A version suffix at the end of a name: "V2", "v3", "2.0", "0", "V12". */
const VERSION_SUFFIX = /\s[Vv]?\d+(\.\d+)*$/;

/** A whole word that marks a wrapped or staked product. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** An exchange name at the start of a name. */
const EXCHANGE_START = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

/** Whether the snapshot records any token for this protocol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** Whether the protocol is a launch candidate under the rule above. */
export function isCandidate(p: SnapshotProtocol): boolean {
  // Each test stands alone: failing any one drops the row, so a wrapped
  // product of a token that already trades cannot slip in past another test.
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_START.test(p.name)) return false;
  return true;
}

/** Years from `listedAt` to `asOf`; null when the listing date is missing or bad. */
export function ageYears(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, (a - b) / DAY_MS / MODEL.days_per_year);
}

/** Whole days from `listedAt` to `asOf`; null when the listing date is missing or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The clamped growth figure a protocol is scored on; a missing change scores 0. */
export function growthPct(p: SnapshotProtocol): number {
  // Missing data scores neutral, not worst and not best: no reported change is 0%.
  const raw = typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  return Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, raw));
}

/** The multiple one protocol gets: base, growth and maturity, clamped. */
export function multipleFor(p: SnapshotProtocol, asOf: string): { multiple: number; growth: number; age: number | null; maturity: number } {
  const growth = growthPct(p);
  const age = ageYears(asOf, p.listed_at);
  // No listing date scores one neutral year, so an undated protocol is neither rewarded nor punished for its age.
  const scoredAge = age ?? MODEL.neutral_age_years;
  const maturity = MODEL.maturity_base + MODEL.maturity_weight * (Math.min(scoredAge, MODEL.maturity_years) / MODEL.maturity_years);
  const raw = MODEL.base_multiple * (1 + growth / 200) * maturity;
  // The clamp is the safety rail: even extreme growth cannot push the multiple past its cap, and a collapsing protocol cannot fall below its floor.
  const multiple = Math.min(MODEL.multiple_cap, Math.max(MODEL.multiple_floor, raw));
  return { multiple, growth, age, maturity };
}

/** The implied value of one protocol's launch, in whole dollars. */
export function impliedValue(p: SnapshotProtocol, asOf: string): number {
  const { multiple } = multipleFor(p, asOf);
  return Math.max(1, Math.round(p.tvl_usd * multiple));
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  age_years: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    multiple: number;
  };
  farm_steps: string[];
}

/** The board: every candidate, watchlist first in coverage, ranked by implied value. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is on the board.
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Every other candidate joins it: the early rows the radar exists to find.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isCandidate(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const { multiple, growth, age, maturity } = multipleFor(p, snapshot.as_of);
    return { p, multiple, growth, age, maturity, implied: Math.max(1, Math.round(p.tvl_usd * multiple)) };
  });
  // Rank is by implied value alone; the slug tiebreak exists only so equal values still order the same way on every run.
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watchlist = new Set(snapshot.watchlist);
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watchlist.has(s.p.slug),
    age_days: ageDays(snapshot.as_of, s.p.listed_at),
    age_years: s.age === null ? null : Math.round(s.age * 100) / 100,
    implied_value_usd: s.implied,
    model: {
      base_multiple: MODEL.base_multiple,
      growth_pct: s.growth,
      growth_multiplier: Math.round((1 + s.growth / 200) * 10000) / 10000,
      maturity_multiplier: Math.round(s.maturity * 10000) / 10000,
      multiple: Math.round(s.multiple * 10000) / 10000,
    },
    farm_steps: farmSteps(s.p, ageDays(snapshot.as_of, s.p.listed_at)),
  }));
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The capital one farm position uses, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The core action for one protocol, from its category, name and main chain only. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('chain')) return `Use ${name} on ${chain} with $${capital} and keep the position active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: five steps, each an action with its cost and its
 * time. Every step is built only from the protocol's own snapshot fields
 * (name, category, chains, TVL, age). Nothing here claims a points program,
 * a snapshot date or a token the record does not show, and the last step
 * says plainly that no airdrop is ever guaranteed.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  // Capital and hold time come from this protocol's own TVL and age, so two rows never share a plan by accident.
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  const steps = [
    `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.`,
    `${actionFor(p, capital, chain)} Cost: $${capital} of capital and about $${gas} of gas. Time: 15 minutes to set up.`,
    `Make one qualifying action each week on ${chain}, such as a deposit, a borrow, a swap or a vote. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Before you withdraw, check the protocol's own rewards page and claim only from the link it publishes; never pay anyone to claim for you. No airdrop is ever guaranteed. Cost: no fee to check. Time: 10 minutes.`,
  ];
  return steps.map((s) => {
    if (s.length > 600) return `${s.slice(0, 596)}...`;
    if (s.length < 20) return `${s} Hold the position and check the protocol's own page.`;
    return s;
  });
}

/** A protocol whose token already trades: set aside, never ranked. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The already-trading protocols, by market cap, for the dashboard's live panel. */
export function alreadyTrading(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** One board row in the dashboard's compact form (farm steps are rebuilt in the page). */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  multiple: number;
  watchlist: boolean;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Everything the dashboard needs, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = alreadyTrading(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      multiple: r.model.multiple,
      watchlist: r.watchlist,
    })),
    live,
  };
  return { board, radar };
}

/** Why a snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** The dashboard's data as one script: window.RADAR, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
