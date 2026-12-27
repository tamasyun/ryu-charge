# CI とブラウザーテスト

GitHub Actions は `.github/workflows/` の設定を読み、トリガー条件に合うイベントでジョブを実行します。`actions/setup-node` で Node.js のバージョンを揃え、`npm ci` でロックファイルを使って依存をインストールします。琉CHARGE の CI は PR と `main` への push を契機に、lint・型チェック・カバレッジを含む4種類のテスト・ビルドを実行します。[GitHub Actions の Node.js ガイド](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs) · [CI の設定](../../.github/workflows/ci.yml)

CI では、Chromium・WebKit と OS の依存ライブラリが入った Playwright 公式コンテナを使います。Playwright の npm パッケージは `npm ci` で入れます。`@playwright/test` を更新するときは、同じバージョンのコンテナとそのダイジェストに `ci.yml` を更新します。[Playwright のコンテナ仕様](https://playwright.dev/docs/docker) · [CI の設定](../../.github/workflows/ci.yml)

`timeout-minutes: 30` は GitHub Actions がジョブを停止するまでの上限です。処理が成功または失敗した時点でジョブは終了します。実際の所要時間は Actions を開き、ジョブ全体と各ステップの時間で確認します。

ブラウザーテストでは地図・投稿・写真プレビュー・分割ファイルの読み込みなどを検証します。手元のブラウザーを準備するときは、開発手順にある Playwright のインストールコマンドを使います。実サービスへの反映は、配信先で別途確認します。[テストとビルド](../process/development.md#テストとビルド)

## カバレッジ

`npm run test:coverage` は Vitest の Node.js・jsdom と Playwright 経由の Chromium で V8 の計測結果を集め、元の TypeScript に対応付ける。`*.browser.test.tsx` は Chromium だけで実行する。src、supabase/functions、scripts の実装を指定し、読み込まれない Worker や起動コードも含める。テスト自身・設定ファイル・SQL・ビルド成果物は指標に含めない。別プロセスの PGlite と `tests/browser` の E2E は合算しない。

- 画像変換は実際の Worker を起動する。別スレッドの V8 実行情報は直接合算できないため、[メッセージ処理のテスト](../../src/data/images/tests/workerMessages.browser.test.tsx)では同じモジュールをページ内で読み込み、MessageChannel を介して画像やエラーを受け取る。タイムアウトと起動失敗は Worker の境界で再現する。
- [Edge Functions の起動テスト](../../tests/unit/edgeStartup.test.mts)では、環境変数と Deno.serve をテスト用に置き換え、登録したハンドラーに Request を渡す。Node.js 側で Deno の npm 指定を同じバージョンのインストール済み SDK に解決し、HTTP 境界でテスト用の応答を返す。SDK 更新時は vite.config.ts と tsconfig の対応も確認する。Deno 実機、実メール配信、本番での認証は計測しない。

`coverage/index.html` で未実行箇所、`coverage/coverage-summary.json` で件数、`coverage/lcov.info` で行・分岐・関数ごとの結果を確認する。CI は npm test の先頭で同じ計測を行い、実行サマリーに4指標を表示する。[Vitest の設定](../../vite.config.ts)では文・分岐・関数・行の下限をすべて100%とする。1つでも未達ならテストコマンドが失敗する。対象を絞った開発中のテストは `npx vitest run ファイル名` で実行し、変更後に全体を再計測する。[4指標の検証記録](../log/2026-12-28-coverage.md)

行の実行だけでは、条件式の別の経路やコールバックの実行を判定できない。例外を返す操作と復旧処理を分け、拒否時の書き込み件数、送信内容、再試行、入力の保持を検証する。外部 API は通信境界で応答を差し替え、クエリやフィルターの組み立ても通す。ブラウザーでは実際の描画、フォーカス、戻る操作、画像変換と分割ファイルの復帰も確認する。

## 画面サイズと履歴の回帰テスト

[デモ画面の E2E](../../tests/browser/demoBrowser.test.mts) で Chromium は幅1280pxと1000px、WebKit は393×852と852×393を往復する。レビューの本文と写真プレビューが保たれること、履歴移動を取り消したときの URL と入力、破棄後の移動、既存の教室編集を確認する。保存前の意図しない書き込みやページエラーも検出する。手元では `npm run test:browser` でブラウザーの全ケースを実行できる。[追加検証の結果](../log/2026-12-28-review-followup.md)
