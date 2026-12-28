# DB マイグレーションの運用

マイグレーションで管理しているテーブルや権限は、DB の構成資料を参照してください。[データベースの構成](../system/database.md)

## ローカル再構築

Docker を起動し、リポジトリのルートで Supabase CLI v3 を使います。

```sh
supabase start
supabase db reset
supabase test db
supabase status
```

`db reset` はローカル DB のデータを消去し、マイグレーションと [`seed.sql`](../../supabase/seed.sql) を適用します。開発用の建物と教室が1件ずつ作成されます。Web アプリから接続するには `supabase status` の API URL と publishable key を `.env.local` に設定します。[開発手順](development.md#環境変数)

写真 URL のオリジンの初期値は `http://127.0.0.1:54321` です。ローカル API の URL を変更した環境では、同じオリジンを `account_private.photo_storage_settings.origin` に設定します。

## マイグレーションの運用

1. スキーマを変更するときは `supabase migration new <name>` で新しいファイルを作り、変更 SQL を保存します。適用履歴の照合に使うため、適用済みファイルの定義は保持します。
2. `supabase db reset` と `supabase test db` をローカルで実行し、アプリや API の該当操作も確認します。定義を補う `backfill_` のファイルは、依存する既存ファイルより古い番号で管理しています。
3. 本番への適用前に、適用済みの履歴と実際のスキーマを確認します。SQL Editor で実行したスキーマ変更にも効力がありますが、Supabase CLI の適用履歴には自動で記録されません。
4. 履歴が揃ったら `supabase db push --remote --dry-run` で対象を確認し、適用対象を確認してから反映します。ローカル環境の初期化には上記の `db reset` を使用します。[スキーマと適用履歴の仕様](../reference/postgresql-and-migrations.md#スキーマと適用履歴)

## 本番との履歴照合

`SUPABASE_ACCESS_TOKEN` を環境変数に設定して、対象の Project Ref を渡します。スクリプトは適用履歴の番号・名前・SQL を Git のファイルと照合します。

```sh
npm run check:migrations -- --live --project-ref <project-ref>
```

履歴は行の配列として受け取り、14桁の文字列の番号、名前、空でない SQL 文の配列を確認します。履歴の欠落や重複、形式の誤りがある場合は照合を中止します。

照合結果に差分がある場合は、その SQL が実際のスキーマに反映されているかを個別に確認します。履歴外の SQL 変更は履歴照合だけでは検出できないため、スキーマの確認と組み合わせます。[履歴照合スクリプト](../../scripts/check-migration-history.mts)

### 2026-12-03 の履歴整理

- 再構築用の `backfill_` 3件、11月24日の4件、`building_reviews` の削除とレビューの一意制約は、対応する本番の定義または後続の定義を確認し、SQL を再実行せず履歴を補記しました。写真 URL・登録フック・レビュー集計ビューの3件は本番に適用し、Git の番号で記録しました。
- 11月の本番固有の補正3件では、既存データの投稿者を調整しました。最初の2件で追加・削除した一時的なカラム、インデックス、ポリシーは現行スキーマに存在しません。再構築用の同番号ファイルは確認済みの履歴を表し、実データへの更新を実行しません。監査はファイル名と本番・Git 両方の SQL ハッシュが揃う場合だけ `historical-data` と判定します。[本番の履歴ハッシュ](../../supabase/migrations/production-data-history.json)
- 旧提案は取り下げました。大学メールでの投稿制限はプロフィール導入時のマイグレーション、写真を削除するための Storage 権限は写真削除用のマイグレーションを参照します。[大学メールでの投稿制限](../../supabase/migrations/20261105164718_add_nickname_profiles_and_authorship.sql) · [写真削除時の権限](../../supabase/migrations/20261106191625_photo_storage_owner_select_for_delete_many_20261107.sql)
- 新規投稿やアカウント削除で使う列権限を明示し、教室と設備の旧匿名投稿ポリシーを除去する追加マイグレーションを用意しました。本番の `rls_auto_enable` は Supabase 管理の定義を維持し、ローカルでは再構築時の補完定義を使います。[権限調整](../../supabase/migrations/20261203143000_align_review_and_photo_grants.sql)
