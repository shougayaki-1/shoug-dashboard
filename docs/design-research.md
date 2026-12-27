# Phase 01 — デザイン指針調査（#2）

確認日: 2026-12-27 JST。既存の各案の README（2026-12-26 調査、#25〜27）を引き継ぎ、公式一次資料の取得結果と本製品への適用を区別する。製品要件・承認境界は [requirements.md](requirements.md)、[decisions.md](decisions.md)、[evaluation.md](evaluation.md) が正本。本書は選定・公式認証・実機合格を意味しない。

## 一次資料と確認できた範囲

| 提供元・資料 | 取得結果と確認内容 |
| --- | --- |
| Apple [Typography（HIG）](https://developer.apple.com/design/human-interface-guidelines/typography) / [公式JSON](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/typography.json) | WebページはJavaScript要求のみ。公式JSONの本文から、文字の大きさ・太さ・文脈や視距離による判読性の確認、プラットフォーム別推奨値の存在を確認。 |
| Apple [Layout（公式JSON）](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/layout.json) | 本文確認。重要な内容を上部・読み始め側に置き、整列、余白、まとまりで階層を表現する考え方。 |
| Apple [Materials（公式JSON）](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/materials.json) / [Meet Liquid Glass（WWDC25）](https://developer.apple.com/videos/play/wwdc2025/219/) | 本文・講演テキスト確認。Liquid Glassは主に操作・ナビゲーションの層と内容の層を区別する表現。内容面全体をガラスにすることは推奨されていない。 |
| Apple [Accessibility（公式JSON）](https://developer.apple.com/tutorials/data/design/human-interface-guidelines/accessibility.json) | 本文確認。理解しやすい操作、複数の知覚方法、利用者に合わせた設定を重視する。 |
| Google [Material 3 Expressive research](https://design.google/library/expressive-material-design-google-research) / [Material Eras](https://design.google/library/material-design-eras) | 公式記事本文確認。色・形・大きさ・動き・グルーピングで重要対象と関連情報を強調する。Googleの研究結果は当製品の実測値ではない。 |
| Google [Material Design 3](https://m3.material.io/) / [Typography](https://m3.material.io/styles/typography/overview) / [Accessible design](https://m3.material.io/foundations/accessible-design/overview) | 今回のテキスト取得ではJavaScript要求のみ。[Layout](https://m3.material.io/foundations/layout/understanding-layout/overview) は取得不可。本文・数値指針の確認済み扱いにせず、未取得として残す。 |
| Google [Material Design 3 in Compose](https://developer.android.com/develop/ui/compose/designsystems/material3) | 公式Android開発資料の本文確認。文字の役割別分類、形状の尺度、面の色調で奥行きと区別を表す仕組みを参照。Composeの具体的なサイズ・単位・APIはChromebook上のWeb要件として転用しない。 |
| Microsoft [Fluent 2 Layout](https://fluent2.microsoft.design/layout) / [Typography](https://fluent2.microsoft.design/typography) / [Color](https://fluent2.microsoft.design/color) | 本文確認。近接・整列と一定の間隔で関係性を示し、文字の役割・太さ・階層を活用する。中立色を基調とし、状態を示す色は重要な情報に限定して他の識別手段と組み合わせる。 |
| Microsoft [Accessibility](https://fluent2.microsoft.design/accessibility) / [Motion](https://fluent2.microsoft.design/motion) | 本文確認。見出し階層、キーボード操作とフォーカスの復帰、配色のコントラスト、ズーム時の情報欠落防止、目的のある動きを考慮する。 |

Appleの公式JSONは実際に本文が取得できたが、Appleの推奨ポイント値は他OSのCSS pxと等価ではない。Googleは公式の代替資料を利用し、M3サイト本文にしかない詳細は断定しない。いずれも公式資料の要約であり、引用した各社の研究や推奨値を独自画面の効果・適合証明にしない。

## 3案の差別化と設計への反映

同じ合成スナップショット、情報21項目と4領域、概算配分30/30/25/15、必須事項の常時可視性、状態の意味を共有した上で、スタイル固有の視線導線を変える。以下は独自の製品設計判断であり、各社公式のグリッド仕様ではない。

| 比較軸 | Apple-inspired (#4) | Google M3-inspired (#5) | Microsoft Fluent-inspired (#6) |
| --- | --- | --- | --- |
| 第一視線 | 上段の大きな時計から予定、開発・承認へ | 上段の色面と独立した形状から現在の主要状態へ | 同一整列グリッド内で要点を比較し、下端のインフラ帯へ |
| 空間・配置 | 上下二段、余白と映像の広い面 | 上段の生活・開発・映像を分けて状態に応じ内部を強調、下段は機器・Web | 上段3列の横断比較と下段全幅監視帯 |
| 文字 | 主情報の大きさを強調、補足との階層 | 役割別の大小と太さで重要対象を拾う | ラベル・値・補足の揃った階層 |
| 色・形・深さ | 暗い静的な面、控えめなエッジ・深さ。内容の常時ぼかしを避ける | 色調で面を分け、意味のある形状や重点の変化を使う | 中立色とアクセント、障害位置を固定して境界・文字でも区別 |
| 動き | 連続的なガラス効果・装飾動作なし | 表現力は静的な状態変化で実現。装飾アニメなし | 変化を状態と文言で示し、常時動作を避ける |
| 評価の焦点 | 時計・予定・映像の視認性、余白の使い方 | 稼働・承認・障害を認知する速さ、色への依存の有無 | 監視項目を比較する速さ、密度が過剰にならないか |

各案のV1〜V3の実装記録は `src/styles/apple/README.md`、`src/styles/google/README.md`、`src/styles/microsoft/README.md` の各独立PRを参照。共通コンポーネントへの統一や外観差だけに縮めることはしない。任意の承認操作は共通の合成境界を使用し、画面を見ているだけでも状況を把握できるようにする。

## 全案共通の安全性と評価

- 色だけで障害・警告・承認を伝えず、文言と位置を使う。不明、停止、欠測、失敗を正常に見せない。
- ヘッダ、重要数値、補足の階層を保ち、キーボード操作・フォーカス復帰・動きの軽減と欠けの検査を共通条件とする。外部への承認実行はない。
- 13.3インチDuet 5の物理1920×1080と実際のCSS viewport、DPRを分ける。ブラウザの1024×576等の合成確認は実機測定ではない。1m/2mからの誤読と所要時間、照明、35%目安輝度、夜間とOS復帰は実機で記録する。
- 07〜23 JSTの表示、減光、動きの軽減は製品運用要件。OS電源制御とアプリの黒画面は異なる。OLEDの焼き付き防止を保証しない。
- [evaluation.md](evaluation.md) の必須ゲートと100点配分を変更しない。実機測定・人間の選定前に点数を創作しない。

## 資産・名称・ライセンス

- Appleの[配布フォント利用条件](https://developer.apple.com/fonts/)は利用範囲を限定し、Chromebook向けにダウンロード・埋込み・再配布できる一般Webフォントとは扱えない。 [SF SymbolsのHIG](https://developer.apple.com/design/human-interface-guidelines/sf-symbols/) と [Design Resources](https://developer.apple.com/design/resources/) も任意配布の許諾ではないため、本Labでは取得・同梱・転用しない。
- Googleの[公式Material Design Icons LICENSE](https://github.com/google/material-design-icons/blob/master/LICENSE)はApache-2.0。これは当該リポジトリのライセンスであって、Googleの全ブランド素材・フォント・写真の包括的許諾ではない。本Labは取り込まず、将来必要となれば資産ごとの条件を確認する。
- Microsoftの[Fluent UI LICENSE](https://github.com/microsoft/fluentui/blob/master/LICENSE)はコードとフォント・アイコンに別の利用条件がある旨を示している。コードのMIT許諾をすべての素材への許諾と読み替えない。表示に使うシステムフォントを指定することと、フォントファイルの再配布は区別する。
- 各案のREADMEでは、OSの既存フォント・独自のSVG/静的表現を使う方針を記録している。各社ロゴ・公式画像・画面コピー・商標資産を含めない。案名は着想元を説明するための区別で、公式製品・提携・認証を示さない。
- 本書は設計の参考資料と保守方針であり、第三者資産を新たに導入する許可や法的保証ではない。

## 残作業と証跡

#2 の一次資料調査、取得制約、設計差別化と資産制約を集約した。M3サイト本文の未取得は残し、公式代替資料の範囲を明示した。実機CSS寸法の測定は #10、同一条件の最終統合試験は #8/#9 と連携する。比較結果と選定には人間の実機評価が必要であり、この調査のみでPhase 01完了にはしない。

Phase 01の合成Lab以外の作業、実データ、認証接続、公開・配備、正式UI選定は実施していない。
