# 開発・テスト・デプロイ

## ローカルでの起動

Git、Node.js 24、npm を使用します。クローンして、リポジトリのルートで依存パッケージと環境変数ファイルを準備します。

```sh
git clone git@github.com:tamasyun/ryu-charge.git
cd ryu-charge
npm ci
cp .env.example .env.local
```

### 環境変数

| 変数 | 設定する値 |
| --- | --- |
| `VITE_SUPABASE_URL` | 開発用 Supabase の Project URL。ローカル Supabase を使う場合は `supabase status` の API URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 同じ環境のフロントエンド用 publishable key |
| `VITE_TURNSTILE_SITE_KEY` | Supabase Auth で Turnstile を使う環境の公開 Site Key。[設定手順](account-security.md#turnstile) |

`.env.local` は Git の管理対象外です。`VITE_` で始まる変数はブラウザーに配信されるため、管理用キーや DB パスワードはサーバー側の環境変数で管理します。検証環境で CAPTCHA を無効にしている場合は、Site Key を空にします。

設定後に `npm run dev` を実行し、表示された URL を開きます。既定値は `http://localhost:5173/` です。環境変数を変更したときは開発サーバーを再起動します。[ローカル Supabase の起動](database-migrations.md#ローカル再構築)

## テストとビルド

`npm test`、`npm run test:coverage`、ブラウザーテストの初回実行前に、Playwright のブラウザーをインストールします。Linux でシステム依存ライブラリも入れる場合は `--with-deps` を付けます。

```sh
npx playwright install chromium webkit
npm run lint
npm test
npm run build
```

| コマンド | 内容 |
| --- | --- |
| `npm run typecheck` | アプリ・テスト・設定・スクリプト、Worker、Edge Functions を個別の型環境で検査 |
| `npm run lint` | ESLint と依存方向・循環の検査 |
| `npm run test:coverage` | Vitest の Node.js・jsdom・Chromium テストから V8 の4指標を計測。[測定範囲](../reference/ci-and-browser-tests.md#カバレッジ) |
| `npm test` | Vitest の計測、DB、Chromium・WebKit の E2E を順に実行 |
| `npm run test:unit` | 機能内の単体テストと共通テストを Vitest で検証。[tests/unit](../../tests/unit) |
| `npm run test:ui` | React の画面部品を Vitest と jsdom で検証。[tests/ui](../../tests/ui) |
| `npm run test:chromium` | Vitest の Chromium で src 配下の `*.browser.test.tsx` を実行。画像処理、地図、投稿を確認 |
| `npm run test:db` | DB の権限や制約を PGlite で検証し、マイグレーション履歴の照合処理を確認。[tests/db](../../tests/db) |
| `npm run test:browser` | Chromium・WebKit で写真処理、地図、投稿、デモなどを検証。[tests/browser](../../tests/browser) |
| `supabase test db` | 起動済みのローカル Supabase でスキーマ・RLS・Auth Hook を検証。[supabase/tests](../../supabase/tests) |
| `npm run build` | Vite で `dist/` にビルド |
| `npm run preview` | ビルドした `dist/` をローカルでプレビュー |

DB・ブラウザーテストが使う画像と SQL は `tests/fixtures/` にあります。[テスト用画像の出所とライセンス](../../tests/fixtures/README.md)

## CI と配信

CI ワークフローを反映すると、PR と `main` への push で GitHub Actions が Node.js 24 で `npm ci`、lint、型チェック、カバレッジを含む全テスト、ビルドを実行します。[CI ワークフロー](../../.github/workflows/ci.yml) · [CI とブラウザーテストの仕様](../reference/ci-and-browser-tests.md) · [初回実行と必須化](github-administration.md#ci-を必須にする)

マイグレーション監査は `main` で毎週月曜の 09:17（日本時間）に実行できます。リポジトリの Actions に `SUPABASE_ACCESS_TOKEN` シークレットと `SUPABASE_PROJECT_REF` 変数を設定すると、本番の適用履歴を読み取り専用で照合します。[監査ワークフロー](../../.github/workflows/migration-audit.yml) · [履歴の照合方法](database-migrations.md#本番との履歴照合)

Vercel には `npm run build` の成果物 `dist/` を配信します。配信先に対応する `VITE_` 変数を設定します。DB マイグレーションの適用、認証設定、Edge Function の配備は Supabase 側で行います。[DB の運用](database-migrations.md) · [認証・Edge Function の設定](account-security.md)

### バンドルの確認

初回に読み込む JavaScript の合計を比較するときは、同じ Node.js バージョンとビルド条件で変更前後をビルドし、リファレンスのコマンドを実行します。[初回バンドルの計測](../reference/frontend-build.md#初回バンドルの計測)

分割ファイルを取得できない場合の復帰は、`node --test tests/browser/bundleLoading.test.mts` で確認します。配信先の確認にはリファレンスにあるヘッダー確認コマンドを使います。[再デプロイとキャッシュ](../reference/frontend-build.md#再デプロイとキャッシュ)
