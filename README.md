# Shoug Dashboard
Personal Ambient Control Center for a 13.3-inch OLED Chromebook. Japanese-first, one-screen, no interaction required to understand status; optional human approval actions. Four areas: life/schedule, AI/development, media, infrastructure. See [requirements](docs/requirements.md), [architecture](docs/architecture.md), [roadmap](docs/roadmap.md), [UI Lab](docs/ui-design-lab.md), [evaluation](docs/evaluation.md), [data contracts](docs/data-contracts.md), [integrations](docs/integrations.md), [security](docs/security.md), [device operation](docs/device-operation.md), [agent workflow](docs/agent-workflow.md), [decisions](docs/decisions.md), [approval workflow](docs/approval-workflow.md). Public repository: synthetic DEMO data only in development artifacts. No real credentials or private records. Status: specification; no live integrations verified.
## Phase 01 foundation (#3)

Node 24. Use `npm ci --ignore-scripts --no-audit`, then `npm run dev` on localhost.
No configuration or credentials required. Use only invented fixtures. Never add provider exports, .env files, device captures or personal records. Inspect staged changes before publishing.

The overview is a contract inspector. Select a scenario to inspect the fixed JST snapshot.
Use `fixture(mode)` from src/fixtures.ts and the schema and selectors in src/domain.ts.
Keep independent components under src/styles/{apple,google,microsoft}. No approval action or provider connection exists here.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run ui` (installed Edge, or BROWSER_CHANNEL=chrome with installed Chrome). Local captures go to ignored captures/. CI runs the same checks without uploading images.

Local evidence before style work: 14 tests, 12 scenarios at each of 1920×1080 and 1280×720 CSS pixels in headless Edge with GPU disabled. Initial single navigation loadEventEnd 54.5 and 44.5 ms respectively, no runtime or idle benchmark. Neither size is a measured Chromebook viewport. Physical readability, overnight testing, independent QA and human selection remain open.

## Lab and synthetic decisions (#8, #11)

The toolbar discovers each installed src/styles/*/index.tsx. Switch styles to compare the same fixture and decision. Changing scenario or pressing the reset button discards the simulated decision. The fixed scenario clock determines expiry. The Lab models one synthetic request at a time, with no login, storage, provider call or execution. Open the highlighted count with Enter, simulate reauthentication, then choose a decision. Escape returns to the dashboard. Expired, superseded and recorded requests are read-only.

Run npm run build and npm run ui to check all installed variants and generate local images for each scenario and dialog. Do not publish captures of real data.

## キオスク（#7）

Lab でスタイルとシナリオを選び「常時表示」を開く。戻るにはブラウザの「戻る」を使う。URL 例は `?kiosk=1&style=apple&scenario=approval`。この PR 単体では基盤画面、各案を組み合わせたビルドでは選んだ画面を表示する。未搭載のスタイルは既定画面に戻る。正式選定は未実施。

- JST の端末時計を分単位で表示し、復帰時に再計算する。07:00 表示、22:00 減光、23:00 黒画面。端末の輝度や電源は操作しない。時刻と移動設定は src/schedule.ts の DisplayConfig を使用する。
- 表示中は 5 分ごとに最大上下左右 2 CSS px 移動する。動きの軽減設定で停止。暗色表示と移動だけで焼き付きを防げる保証はない。
- 時計以外は合成サンプル。新しい閲覧セッションではモックの有効期間を開始時刻に合わせ、承認件数だけを表示する。Lab の模擬決定を引き継がず、操作・実行はできない。
- ブラウザの切断通知で時刻以外の値を隠し、最後に表示した時刻と更新停止を示す。再接続は 1 秒待って同梱データを読み直す。復帰前に再切断すると待ち時間を倍増し、最大 30 秒に制限する。ブラウザのオンライン状態は外部サービスの稼働を証明しない。
- README 冒頭のビルド後に `node tests/kiosk.mjs`、`node tests/soak.mjs` を実行。前者の画像は captures/kiosk/ に保存する。後者はオフラインの各案で 7 日分の時刻境界を加速し、DOM・ヒープの観測値を JSON Lines で標準出力する。合成サンプルの前のみ GC を要求する。環境変数 SOAK_SECONDS に秒数を設定すると各画面で実時間検査も追加する。例えば 3600 は画面ごとに 1 時間。時刻を変更するのは合成試験のページ内だけ。
- [Duet 5 実機確認票](docs/kiosk-device.md)に全画面、明るさ、スリープ、距離と一晩の確認手順を記載。

## 端末設定と読み取り専用データ源（Phase 01）

- Lab の「端末設定」で CSS 表示領域、画素比、ブラウザのオンライン状態、動きの軽減を確認。表示・減光・黒画面は JST の同日内で早い順に設定する。「この端末に保存」はブラウザ内の shoug.device.v1 に表示設定だけを保存する。保存できない場合は「この画面だけに適用」を使う。一時設定は常時表示へのリンクのフラグメントに含まれる。共有端末では初期値に戻して再保存する。
- スタイルとシナリオを選び「常時表示」を開く。単一 HTML は同梱デモ専用。常時表示では時刻、データ源、更新時刻、欠測・更新停止件数を表示し、読み取りに失敗したら値を隠して再試行する。Lab の比較・承認操作は引き続き固定の合成データのみを使う。
- ローカル接続は Node 24 と依存関係の準備後、同じ端末で `npm run dev -- --host 127.0.0.1` を実行し、表示された HTTP アドレスを開く。「端末設定」でローカル接続を選び、適用後に常時表示を開く。ブラウザから同一オリジンの `GET /__demo__/snapshot?scenario=normal` 等を使用する。任意の接続先、実データ、認証情報、書き込みは受け付けない。Vite プレビューでも利用可能。
- 表示中は分境界と復帰時に取得する。開始時点からの申請期限を維持し、データの構造・合成シナリオとの一致と時刻を検査する。20 秒超の古い応答や 5 秒超の未来の応答を拒否する。取得の制限は 5 秒、再試行間隔は 1〜30 秒。画面を隠した時と黒画面では要求を中止する。読み取り元が復帰しても検査に通るまで以前の正常値を再表示しない。
- `npm run build` 後の `node tests/device.mjs` で設定の入力・保存、同一端末の応答、非デモ応答の拒否、再試行、切断・復帰を確認できる。実回線、実機、遠隔管理や実サービス連携は対象外。

[距離・表示項目の設定、合成工程と統合候補の受入条件](docs/display-acceptance.md)


## Public GitHub read-only local trial (Phase 03, provisional)
The owner authorized only the fixed public repository shougayaki-1/shoug-dashboard. The original synthetic Lab remains separate. The Microsoft-inspired working view is not formal selection; physical #10 remains open.

- Run npm run build:live to generate the separate dist-live output, then npm run live (Node 24). Open http://127.0.0.1:4174/live.html on the same computer. Do not port-forward or expose this unauthenticated local server.
- The first snapshot request performs anonymous GitHub GETs only (Issues, Pull Requests, latest observed main push workflow). One singleton process polls at most every 15 minutes with a 30-request rolling per-hour process cap, including pagination / errors; restart resets the in-memory cap, so do not restart to bypass it. No token or provider writes. The CI row is a run observation, not proof of current main HEAD or business health.
- All unconfigured facts remain unknown, separate from synthetic demos. No personal weather/calendar/tasks/approvals, auth, other repo, local telemetry, cloud resources or deployment. Stop with Ctrl-C; no persistent data/credentials. Network refusal or partial page coverage yields explicit unavailable/error rather than false zero.
- npm run build and offline Lab distribution remain unchanged. Synthetic tests use an in-memory fixture and isolated loopback only; real upstream smoke is a separate bounded observed run.

## Local Mac/Ollama read-only pilot (Phase 04)
This separate pilot is currently a local candidate stacked on unmerged Draft #36; it does not merge or replace Phase 03. Run npm run build:local and npm run local using Node 24, then open http://127.0.0.1:4175/local.html on the same Mac. Do not port-forward or expose this unauthenticated loopback process. Stop with Ctrl-C; no persistent job.

Only numeric Mac observations (load average, total/free memory, root filesystem capacity/free) and aggregate counts of model-list entries and loaded models via the fixed local Ollama API (not a physical file count) are admitted. Load average is not CPU utilization; free memory is not available memory or pressure; loaded models are not evidence of inference. No model names, paths, host/user identity, raw provider payload or credentials are exposed. Unsupported / stale / failed observations withhold values; no false zero. The public GitHub view and synthetic Lab remain separate and unchanged. Windows, GPU, NAS, rendering, remote access, cloud, operational logs and model control are out of scope. Synthetic test fixtures never access the real host or Ollama.
