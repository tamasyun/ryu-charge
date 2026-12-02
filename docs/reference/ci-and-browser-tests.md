# CI とブラウザーテスト

GitHub Actions は `.github/workflows/` の設定を読み、トリガー条件に合うイベントでジョブを実行します。`actions/setup-node` で Node.js のバージョンを揃え、`npm ci` でロックファイルを使って依存をインストールします。琉CHARGE の CI は PR と `main` への push を契機に、lint・4種類のテスト・ビルドを実行します。[GitHub Actions の Node.js ガイド](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs) · [CI の設定](../../.github/workflows/ci.yml)

CI では、Chromium・WebKit と OS の依存ライブラリが入った Playwright 公式コンテナを使います。Playwright の npm パッケージは `npm ci` で入れます。`@playwright/test` を更新するときは、同じバージョンのコンテナとそのダイジェストに `ci.yml` を更新します。[Playwright のコンテナ仕様](https://playwright.dev/docs/docker) · [CI の設定](../../.github/workflows/ci.yml)

`timeout-minutes: 30` は GitHub Actions がジョブを停止するまでの上限です。処理が成功または失敗した時点でジョブは終了します。実際の所要時間は Actions を開き、ジョブ全体と各ステップの時間で確認します。

ブラウザーテストでは地図・投稿・写真プレビュー・分割ファイルの読み込みなどを検証します。手元のブラウザーを準備するときは、開発手順にある Playwright のインストールコマンドを使います。実サービスへの反映は、配信先で別途確認します。[テストとビルド](../process/development.md#テストとビルド)
