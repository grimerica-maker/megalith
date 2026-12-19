# Megalith 0.5.0-alpha.8 · Performance report

## What changed

Each shot now uses one authoritative simulation for its result, animation and any end-of-raid payout. Finishing manually also shares that result with the browser response. Reopening a raid or requesting a full replay still reconstructs it from the saved level and shots. No simulation is cached across requests.

The server builds settlement silhouettes, layout strings and stages from one ordered block query. Disaster and projectile animations skip preparing unused replay frames. Water simulation buffers belong to a single strike and are cleared every step. The time step, forces, damage, replay cadence and loot rules are unchanged.

## Timings on the same development machine

Times are in milliseconds. Each entry is the median of three run-level statistics. The p95 column describes slower calls. Each run uses nearest-rank percentiles, so the raid p95 is the slowest of only nine raids. Treat these as local comparisons, especially in the tails.

| Server work | Alpha 7 median | Alpha 8 median | Median time saved | Alpha 7 p95 | Alpha 8 p95 |
|---|---:|---:|---:|---:|---:|
| Island view, 128 settlements | 6.72 | 4.97 | 26% | 9.72 | 7.19 |
| Fire one shot | 30.99 | 16.05 | 48% | 77.04 | 28.04 |
| Finish all four shots, including payout | 141.93 | 61.51 | 57% | 265.15 | 85.55 |
| One Flood simulation | 101.62 | 101.34 | under 1% | 125.57 | 132.50 |

The single Flood time barely changed and its p95 rose. The results do not establish a Flood speedup. Combat and map timings exclude network delivery, browser drawing, animation playback and player input time.

## Repeat the server measurements

Use a clean extraction of each release. Copy tools/profile.mjs from alpha 8 into the tools directory of the alpha 7 extraction. Install dependencies in both copies. Run the following commands from each project directory on an idle host.

```sh
node --no-warnings tools/profile.mjs
node --no-warnings tools/flood-burst.mjs 64
```

The profile uses Node v24.24.0 and in-memory SQLite in these runs. Each invocation warms up 10 island reads, two raids and three Floods, then measures 100 reads of 2,944 blocks, nine independent four-shot Keeper fights and 20 simulations against a 23-block settlement. Timings cover the entire shot handler including persistence. The fight timer starts after raid setup. The same fixture, wind seed and aim are used every time. All six runs produced the same SHA-256 digest over the sampled world, shot responses, full replay, selected player balances, blocks, Flood result and recorded disasters. This checks the fixtures, with broader cases covered by the regression suite.

The included benchmarks/alpha.7.json and benchmarks/alpha.8.json hold the run results, output checksums and a separate on-disk burst per release. The latter submits 64 settlements with 1,701 blocks to the queue together. Both recorded 64 season results and 64 monuments and passed the SQLite integrity check.

| On-disk Flood burst, one sample per build | Alpha 7 | Alpha 8 |
|---|---:|---:|
| Elapsed | 7.27 s | 6.94 s |
| Processing p95 | 179 ms | 179 ms |
| p95 including queue | 6.93 s | 6.62 s |
| Peak sampled resident memory | 145 MiB | 158 MiB |

Large simultaneous endings can still delay players by seconds. The higher memory sample needs repeat measurement on staging. These runs cannot establish a player limit or public-server latency.

## Island rendering

Chromium ran a local game using a disposable board. Twelve synthetic resize events within one frame triggered 12 island paints in alpha 7 and one in alpha 8. Changing only the viewport height from 900 to 760 pixels at 1440 pixels wide left the old canvas at 900 pixels. It now matches the 760-pixel display. The renderer also rounds fractional pixel dimensions before comparing sizes. The check counts redundant paints. Frame rate was not measured.

To repeat, open the island at device scale 1. Count the island sky gradient calls on the map context during a burst of resize events using the snippet below. Reload after checking. Resize the viewport vertically and check that the canvas height matches its client height.

```js
const map = document.querySelector('#map')
const g = map.getContext('2d')
const gradient = g.createLinearGradient
let paints = 0
try {
  g.createLinearGradient = function (...a) {
    if (a[0] === 0 && a[1] === 0 && a[2] === 0 && a[3] === map.clientHeight) paints++
    return gradient.apply(this, a)
  }
  await new Promise(requestAnimationFrame)
  paints = 0
  for (let i = 0; i < 12; i++) window.dispatchEvent(new Event('resize'))
  await new Promise(requestAnimationFrame)
  console.log(paints, map.height, map.clientHeight)
} finally {
  g.createLinearGradient = gradient
}
```

## Earlier Living Shores measurements

The following 256-settlement comparison predates alpha 8 and concerns the choice of queue scheduling.

### Living Shores · Flood burst test

The test submits 256 settlement jobs together to one Node 24.24 process. Each job applies the real Flood to a settlement in a disposable on-disk SQLite database. There were 6,821 building cells in total. The benchmark checks for all 256 season records, 256 monuments and a successful SQLite integrity check. Both runs passed.

| Measurement | Single batch | Yield between jobs |
|---|---:|---:|
| Total elapsed | 27.70 s | 29.11 s |
| Settlements per second | 9.2 | 8.8 |
| Median processing | 97 ms | 101 ms |
| 95th percentile processing | 171 ms | 187 ms |
| 95th percentile including waiting | 26.54 s | 27.52 s |
| Largest timer delay | 27,694 ms | 282 ms |
| Peak sampled resident memory | 255 MiB | 220 MiB |

These are single runs on a shared development machine. The benefit is time for timers and socket handling between jobs. The queue adds a small throughput cost. It cannot shorten the physics computation. In the server, scheduled board updates yield between boards and player refreshes take turns. A single board still resolves its members together. A busy board can therefore block longer than a single job in this test.

This benchmark measures settlement processing with real storage and simulated arrivals. It excludes internet latency, bot turns, concurrent browser connections, and WebSocket broadcasts. The results do not establish a safe public player limit. For a public event, stagger board endings and measure response times on staging hardware first. A worker pool for isolated physics and serialized database commits would be a useful next step if wait times are excessive.

Run from the extracted project after installing dependencies. The benchmark creates and removes its own temporary database under the working directory.

```sh
node tools/flood-burst.mjs 256 --batch
node tools/flood-burst.mjs 256
```

Raw results are included in burst-baseline.json and burst.json.
