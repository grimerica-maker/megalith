# Living Shores · Flood burst test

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
