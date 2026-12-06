# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kskbl123868/makefun-token-radar-muse/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kskbl123868/makefun-token-radar-muse/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Built for the make.fun bounty: https://make.fun/bounty/token-radar-01

A token launch radar for make.fun bounty `token-radar-01`. It reads one
sealed snapshot of the protocol universe and writes a dashboard that ranks
the protocols that record no token yet by what their launch would be worth,
each with the steps to farm it.

## What it does

`main.ts` (Node 22, standard library only) reads the sealed snapshot,
scores every launch candidate, and writes:

- `board.json` — the ranked board (197 rows on this snapshot)
- `dashboard/z-data.js` — the dashboard's data, generated from the same board
- `dashboard/` and `screenshots/` — copied through to the output
- `dossier.json` — built with the kit's `vendor/makefun-board.ts`

## The model

A protocol is a launch candidate when the snapshot records no token for it
(both `gecko_id` and `symbol` are null) and it is not a wrapped, staked or
bridged product of a protocol whose token already trades: its category is
not Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked
BTC or CEX; its name does not end in a version suffix, carries no whole
word wrapped / staked / staking, and does not start with an exchange name.
The snapshot's 40-protocol watchlist is the floor — every watchlist slug is
on the board — and every other candidate joins it.

Implied value, from the snapshot's own figures only:

```
growth   = clamp(change_7d, -50, +200)%; a missing change scores 0
age      = (as_of - listed_at) in years (365.25 days); a missing listing date scores 1 year
multiple = 0.35 * (1 + growth / 200) * (0.85 + 0.15 * min(age, 6) / 6), clamped to [0.10, 1.25]
implied  = round(tvl_usd * multiple)
```

No protocol name is special-cased. Protocols whose token already trades
are set aside with their market cap in the dashboard's "Already trading"
panel and are never ranked.

## Methodology — how to read and reproduce this board

The board answers one narrow question: if a protocol launched a token
tomorrow and its recorded size stayed as it is, what would that launch be
worth? It is an estimate built from the snapshot alone, not a price
forecast and not a prediction that any token will appear.

The value starts from the protocol's locked value. That figure is scaled
by a base factor of 0.35, then moved a little by how its locked value
changed over the last seven days — fast growth lifts the factor, a sharp
fall lowers it, and wild swings are trimmed at the edges so no single week
can dominate. It is moved a little more by how long the protocol has been
tracked without a token on record, up to six years, on the view that a
longer-running protocol has had more time to build something worth
launching. The finished factor is then held inside a fixed band, and
multiplying it by the locked value gives the implied value in dollars.

Only protocols with no token fields at all are ranked. From those, the
board drops anything that looks like a repackaged product of a token that
already trades: bridge and liquid-staking style categories, names that end
in a version number, names carrying a wrapped or staked word, and names
that open with a big exchange's name. Everything that survives is ranked,
watchlist or not. Protocols whose token already trades are not ranked at
all; the dashboard lists the largest of them separately, with market cap,
so a market price is never mixed into a modelled estimate.

To reproduce this board from the sealed snapshot:

```sh
mkdir -p out out2
MAKEFUN_OUTPUT_DIR=out  node main.ts --input <path to snapshot.json>
MAKEFUN_OUTPUT_DIR=out2 node main.ts --input <path to snapshot.json>
diff -r out out2   # must report no differences
```

A correct pair of runs gives these hashes on this snapshot:

- `board.json` — `d83f6539c59703c39e7bbc520618f7104af40b0e2ef13551bc9eeae319eacc1c`
- `dossier.json` — `1b6600258336fde54ba16a3e6bce509a013cbd50f543dfbb52e607a683c0e961`
- `dashboard/z-data.js` — `a3bbf43edf2196f1065857dd2120257145ecd885bfb23f6cc3e14d913e8c58a2`

The snapshot behind the board is dated 2026-11-14 and was fetched that
day from DefiLlama's protocols endpoint. It holds 758 protocols at or
above $5,000,000 of locked value, and the watchlist floor is $50,000,000,
which leaves 40 protocols on the watchlist. The board built from it has
197 rows, all 40 watchlist protocols among them, and its top row is
sentora-curator at $857,296,917. If a re-run gives different counts, a
different top row, or different hashes, the snapshot or the code has
changed — do not trust that board.

## Language

The snapshot is DefiLlama's record, not proof: the dashboard says a
protocol "records no token", never that it has none. Implied value is the
entry's own estimate, not a price. No airdrop is ever guaranteed.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Run it twice: both runs write byte-identical output. Open
`out/dashboard/index.html` in a browser — the page works with no network.
