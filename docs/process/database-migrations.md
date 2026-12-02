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

照合結果に差分がある場合は、その SQL が実際のスキーマに反映されているかを個別に確認します。履歴外の SQL 変更は履歴照合だけでは検出できないため、スキーマの確認と組み合わせます。[履歴照合スクリプト](../../scripts/check-migration-history.mjs)
