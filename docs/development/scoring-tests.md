---
tags: [testing, points, scoring]
updated: 2026-12-27
---

# Scoring tests

`tests/scoring.test.js` builds a whole 2027 tournament in an in-memory Firestore
(`tests/helpers/fakeFirestore.js`), plays it through the real services and
repositories (`tests/helpers/tournamentSim.js`), and compares the scores with
numbers worked out by hand. Teams are named `<Region> <seed>`.

Add to it when a change touches scoring, max points or Opening Round picks. Work
the expected numbers out by hand first; never copy them from the code's output.

## Why the maximum is 193

```mermaid
flowchart TD
  A["Opening Round: 0 to 16 games, worth 0"] --> B["Round of 64: 10 wins x 2 = 20"]
  B --> C["Round of 32: 10 wins x 3 = 30"]
  C --> D["Sweet 16: 8 wins x 5 = 40"]
  D --> E["Elite Eight: 4 wins x 9 = 36"]
  E --> F["Final Four: 2 wins x 17 = 34"]
  F --> G["Title game: 1 win x 33 = 33"]
  G --> H["Maximum: 193"]
```

It takes ten picks in ten different four-team groups that reach all eight region
halves.

## Lineups and midway scores

Every lineup follows the entry rule: pick N is seeded N or lower on the bracket.
`register()` checks it. The server rejects a participant's lineup that breaks the
rule; admin edits are exempt so an admin can repair an entry.

| Lineup     | Picks                                                                      | Max |
| ---------- | -------------------------------------------------------------------------- | --- |
| Best       | East 1, East 2, West 3, West 4, South 5, South 6, Midwest 7 and 8, West 9 and 10 | 193 |
| All East   | East 1, 16, 8, 9, 5, 12, 4, 13, 6, 11                                      | 88  |
| Long shots | All four 16 seeds and 15 seeds, East 14, West 14                           | 193 |

Better seed always wins; equal seeds go East, West, South, Midwest. Cells are
scored + remaining.

| After       | Best      | All East | Long shots |
| ----------- | --------- | -------- | ---------- |
| Start       | 0 + 193   | 0 + 88   | 0 + 193    |
| Round of 64 | 16 + 167  | 10 + 78  | 0 + 0      |
| Round of 32 | 28 + 88   | 16 + 64  | 0 + 0      |
| Sweet 16    | 38 + 59   | 21 + 59  | 0 + 0      |
| Elite Eight | 47 + 50   | 30 + 50  | 0 + 0      |
| Final Four  | 64 + 33   | 47 + 33  | 0 + 0      |
| Title game  | 97 + 0    | 80 + 0   | 0 + 0      |

With one upset (East 16 beats East 1) the Best lineup has 14 after the Round of
64: seven winners at 2. East 1 takes with it the games only it could win: Round
of 64, Round of 32 and Sweet 16 (2 + 3 + 5 = 10). With West 9 and West 10 also
out (5 + 5), the maximum is 193 - 20 = 173, so 159 remain.

## Year

The tests use 2027, the first season with 12 Opening Round games. They only ever
write to the in-memory database, so no real data is involved.
