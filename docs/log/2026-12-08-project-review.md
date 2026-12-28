# 琉CHARGE プロジェクトレビュー

> ソースとテストへのリンクはレビュー時点の `e920416` を参照します。現在の構成は[リファクタリングの検証記録](2026-12-28-review-followup.md)を参照してください。

2026年12月8日に、公開画面、投稿と認証、DB・Storage、テスト、配信・運用をレビューしました。既存テスト207件、lint、型チェック、ビルドが通過しました。優先する修正は、投稿者名の取得に失敗しても建物一覧を使えるようにすることです。

- 調査対象はローカルの `main`（`e920416`）です。作業ツリーはクリーンで、レビュー時点の `origin/main`（`e69503c`）との差分は文書のみでした。
- 主な構成は React 19.3.0、Vite 8.3.4、TanStack Query 5.108.4、Leaflet 1.9.4、Supabase JS 2.117.3、PostgreSQL 17（ローカル設定）、Vercel です。パッケージのバージョンはロックファイルで確認しました。
- この記録は、[enPiT の外部レビューへの対応まとめ](2026-12-08-code-review-response.md)に続く現行コードの確認です。

## 修正候補

### REV-01 投稿者名の取得に失敗すると建物一覧が表示されない

**重要度 中・確度 高**

建物一覧の取得は、建物・教室・設備の取得が成功した後に投稿者名を取得します。プロフィールの問い合わせが失敗するとサービス全体がエラーになり、初回表示では建物一覧が空になります。建物データには成功応答、投稿者名にはエラーを返すテスト用データで再現しました。同じ投稿者名取得処理はレビュー一覧でも使われています。

投稿者名を取得できないときは、既存の「投稿者不明」表示を使います。テストではプロフィール取得だけが失敗しても建物・教室・設備を閲覧できることと、投稿者名の取得が成功する場合は通常どおり表示することを確認します。

[建物一覧の取得](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/services/buildings.js#L46) · [投稿者名の取得](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/services/profiles.ts#L6) · [建物一覧の状態](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/hooks/useCampusBuildings.js#L11) · [投稿者名の代替表示](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/utils/nickname.js#L14)

### REV-02 API の行数上限を超えた写真とレビューが一覧から漏れる

**重要度 中・確度 高（行数上限に達する場合）**

写真は建物内の全教室分を一括取得し、レビュー一覧は教室単位で一括取得します。どちらも次ページを取得しません。1,001件のうち Data API が先頭1,000件を返す条件を模擬したところ、後続の写真とレビューが表示用データに含まれませんでした。建物全体で取得上限に達すると、写真を登録済みの教室でも写真が表示されない場合があります。レビュー詳細の件数と平均は取得済みの行から計算するため、建物側のDB集計とずれる可能性があります。

写真は選択中の教室単位で取得し、写真とレビューの両方で安定した並び順によるページ送りを実装します。件数・平均は既存のDB集計を使います。上限を超えるテスト用データで、2ページ目以降にアクセスでき、一覧と詳細の件数・平均が一致することを確認します。

[写真の取得](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/services/RoomPhotos.js#L7) · [レビューの取得](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/services/reviews.js#L7) · [詳細の評価表示](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/components/reviews/ReviewList.jsx#L36) · [Supabase の行数上限](https://supabase.com/docs/guides/local-development/cli/config#apimax_rows)

### REV-03 設定不足でスキップしたマイグレーション監査が成功扱いになる

**重要度 低・確度 高**

接続設定が欠けている場合、定期監査はログに通知を残し、照合を実行せずに成功で終了します。環境変数を空にしてワークフローのシェル処理を実行し、終了コード `0` を確認しました。CI の成功表示だけを見た場合、監査が走った実行と区別できません。

監査を有効にしている環境では設定不足をエラーにします。設定が欠けるケースと、設定がそろって照合へ進むケースの両方を確認します。

[定期監査ワークフロー](../../.github/workflows/migration-audit.yml#L24)

## 設計と公式仕様の照合

| 項目 | 確認したこと |
| --- | --- |
| 登録と投稿 | 大学メールの制限を Supabase Auth の登録フックで適用し、同一教室・利用者の重複レビューはDBの一意制約で防ぎます。 [登録設定](../../supabase/config.toml#L17) · [一意制約](../../supabase/migrations/20261202064620_enforce_one_review_per_room_and_user.sql) · [Supabase Auth Hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) |
| RLS と評価集計 | 評価集計ビューは `security_invoker` を使い、元テーブルへのアクセスに呼び出し元の権限を適用します。PGlite のテストで集計値と読み取り範囲を確認しました。 [集計ビュー](../../supabase/migrations/20261202144401_add_room_review_overview.sql) · [DBテスト](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/tests/db/reviewOverviewDb.test.mjs) · [PostgreSQL 17 の CREATE VIEW](https://www.postgresql.org/docs/17/sql-createview.html) |
| アカウント削除 | Edge Function がセッションを照合し、削除前に本人のメール OTP を求めます。単体テストとDBテストでは、許可・拒否と途中失敗からの再試行を確認しました。 [削除ハンドラー](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/supabase/functions/delete-account/handler.js#L34) · [単体テスト](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/tests/unit/deleteAccountHandler.test.mjs) · [Supabase の getUser](https://supabase.com/docs/reference/javascript/auth-getuser) |
| CI と配信 | CI は GitHub Actions をコミット SHA で、Playwright 1.65.0 のイメージをダイジェストで固定しています。Vercel の設定には `/` と `/index.html` に対する強制モードの CSP があります。 [CI](../../.github/workflows/ci.yml#L8) · [Vercel 設定](../../vercel.json#L14) · [GitHub Actions の指針](https://docs.github.com/en/actions/reference/security/secure-use) · [Playwright のバージョン固定](https://playwright.dev/docs/docker#image-tags) |

## 検証結果

macOS arm64・Node.js 25.1.0 の隔離コピーで、既存の依存を使って実行しました。CI は Ubuntu 24.04・Node.js 24 の設定です。

| 検証 | 結果 |
| --- | --- |
| ESLint・TypeScript | lint と型チェックが通過 |
| 単体・UI・DB・ブラウザー | 単体83件、UI55件、DB8件、ブラウザー61件の計207件が通過。ブラウザーでは Chromium と WebKit で地図・写真・キーボード操作・旧バンドルからの復帰を確認 |
| ビルド・サイズ | 本番向けビルドが成功。初回画面に必要な JavaScript は8ファイル、gzip で231.3 kB。 [計測手順](../reference/frontend-build.md#初回バンドルの計測) |
| 依存パッケージ | 照合した公開パッケージ12件について、対象バージョンに該当する GitHub レビュー済みアドバイザリは0件。 [GitHub Advisory Database](https://docs.github.com/en/rest/security-advisories/global-advisories) |

今回の結果はリポジトリの設定とローカル検証に基づきます。本番の設定・実アカウント操作、空の Supabase 環境からの再構築、依存関係全体の監査は追加確認の対象です。既存の `project-review`、Supabase、Postgres のガイドを参照しました。
