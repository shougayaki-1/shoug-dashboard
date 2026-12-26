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
