# CI とブラウザーテスト

GitHub Actions は `.github/workflows/` の設定を読み、トリガー条件に合うイベントでジョブを実行します。`actions/setup-node` で Node.js のバージョンを揃え、`npm ci` でロックファイルを使って依存をインストールします。琉CHARGE の CI は PR と `main` への push を契機に、lint・4種類のテスト・ビルドを実行します。[GitHub Actions の Node.js ガイド](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs) · [CI の設定](../../.github/workflows/ci.yml)

Playwright の実行には、テスト対象のブラウザー本体と OS の依存ライブラリが必要です。CI は `npx playwright install --with-deps chromium webkit` で準備します。ブラウザーテストでは地図・投稿・写真プレビュー・分割ファイルの読み込みなどを検証します。実サービスへの反映は、配信先で別途確認します。[Playwright の CI ガイド](https://playwright.dev/docs/ci) · [テストとビルド](../process/development.md#テストとビルド)
