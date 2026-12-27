# BoronCalc

実験室での試薬調製のための濃度計算 Web アプリです。ブラウザだけで動き、入力値はどこにも送信されません。

公開ページ: https://hemicryptophane.github.io/conc-calc/

## できること

| タブ | 内容 |
|---|---|
| 秤量→液量 | 量り取った質量から最終液量（メスアップ量） |
| 液量→秤量 | 目的濃度と液量から秤量値。秤量値がずれたときの2案（液量調整 / 実濃度を記録） |
| 希釈 | C1V1 = C2V2。分取量が小さいときの中間希釈案、半端なときの全量切り上げ案 |
| 混合 | 複数の原液を指定の終濃度で混ぜるときの各添加量と溶媒量 |
| 単位換算 | M・mM・µM ⇄ mg/mL・µg/mL・w/v%・ppm（分子量で換算） |
| %・ppm | 質量%（w/w）、w/v%、v/v%、ppm の調製量と逆算 |
| 緩衝液 | Henderson–Hasselbalch 式。原液混合 / 固体秤量 / 強塩基で滴定 |
| 元素濃度 | ホウ素などの元素濃度（mg/L）から塩の秤量値 |
| 参照換算 | 以前の調製（質量・液量・濃度）を基準に、新しい質量から液量 |
| Stewart法 | A488 からリン脂質濃度（mM）。標準点から検量線（傾き・切片・R²）も計算 |
| 試薬リスト | よく使う試薬の分子量を登録（ブラウザに保存） |

分子量は編集でき、純度補正も入れられます。結果の下に計算過程を表示します。

## 構成

- `calc.js` 計算ロジック（画面から独立）
- `app.js` 画面
- `tests/calc.test.js` 検算テスト（過去の計算例と Stewart_calibration.xlsx の検量線を再現）

テストの実行: `node --test`

## Mac アプリ

同じ画面と計算を Mac アプリ（BoronCalc.app）としても使えます。オフラインで動きます。

- ダウンロード: [Actions の mac-app](https://github.com/Hemicryptophane/conc-calc/actions/workflows/mac.yml) で最新の成功した実行を開き、下の Artifacts から `BoronCalc-mac` を取得（GitHub へのログインが必要。Apple Silicon / Intel 両対応、macOS 11 以降）。展開すると `BoronCalc-mac.zip` があるので、もう一度展開
- 初回は「開発元を確認できない」と出るので、Finder でアプリを右クリック →「開く」。macOS 15 以降は「システム設定 → プライバシーとセキュリティ」の「このまま開く」
- 自分でビルドする場合: `./mac/build.sh`（Xcode のコマンドラインツールが必要）→ `dist/BoronCalc.app`

Mac アプリは Web 版の `index.html` / `calc.js` / `app.js` をそのまま同梱しているので、計算の修正は両方に反映されます（main に変更を送るたびに自動でビルドされます。タグ `v*` を付けると Release にも添付されます）。
