# Supabase のマイグレーションと PostgreSQL

## スキーマと適用履歴

Supabase CLI がマイグレーションを適用すると、SQL の変更内容と対応するバージョンの適用履歴を DB に記録します。SQL Editor で実行した変更はスキーマに反映されます。対応するマイグレーションの履歴は別途照合が必要です。スキーマと履歴の両方を確認すれば、同じ SQL を再実行してよいか判断できます。[Supabase のマイグレーション](https://supabase.com/docs/guides/deployment/database-migrations) · [本番との履歴照合](../process/database-migrations.md#本番との履歴照合)

Supabase CLI v3 の `supabase db reset` はローカル DB を作り直し、マイグレーションと seed を適用します。`supabase migration list --remote` はリンク先との適用履歴を比較します。`supabase db push --remote --dry-run` は適用対象の一覧を表示します。出力は適用候補を示すため、テーブルやポリシーの定義も別途照合します。[Supabase CLI の db push](https://supabase.com/docs/reference/cli/supabase-db-push) · [琉CHARGE のローカル再構築](../process/database-migrations.md#ローカル再構築)

## 一意制約と行レベルセキュリティ

PostgreSQL の複合一意制約は、指定した列の値の組み合わせの重複を拒否します。ユニーク制約や一意インデックスへの違反は SQLSTATE `23505` です。制約を追加する前に既存の重複を確認します。琉CHARGE のレビューでは `(room_id, user_id)` を一意にし、同じ教室への再投稿を画面で案内します。[PostgreSQL 17 の制約](https://www.postgresql.org/docs/17/ddl-constraints.html) · [エラーコード](https://www.postgresql.org/docs/17/errcodes-appendix.html) · [DB の構成](../system/database.md)

行レベルセキュリティ（RLS）は、テーブルへの操作権限を持つロールについて、どの行の参照・更新などを許可するかをポリシーで制御します。RLS が有効なテーブルで、操作とロールに適用されるポリシーがなければ、一般ロールは該当行にアクセスできません。アクセス確認では管理ロールとアプリが使うロールの両方を区別します。[PostgreSQL 17 の RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) · [琉CHARGE の DB と権限](../system/database.md)

## Supabase の型を生成する

データベースのマイグレーションをローカル DB に適用した後、Supabase CLI で公開スキーマから `src/shared/lib/database.types.ts` を生成します。CI は `npm run typecheck` で型を検証します。[クライアントの通信テスト](../../src/shared/lib/createSupabaseClient.test.mts)では、生成ファイルの公開対象が public のみであることと、SDK の読み取り・書き込み・RPC のスキーマ指定がその対象と一致することを検証します。実 DB と型の同期は、ローカルで再生成した差分から確認してください。

```sh
npx supabase@3.5.0 start
npx supabase@3.5.0 db reset
generated=$(mktemp)
formatted=$(mktemp)
npx supabase@3.5.0 gen types --schema public > "$generated" &&
  npx prettier@3.10.1 --parser typescript --no-semi --single-quote "$generated" > "$formatted" &&
  mv "$formatted" src/shared/lib/database.types.ts
npm run typecheck
```

通常利用・デモの読み取りは `createProjectClient` で生成した `Database` 型を使います。既存の JavaScript は Vite で引き続き読み込めます。型検証は TypeScript に移行したファイルに適用し、新たなサービスも段階的に移行します。マイグレーションにテーブル・ビュー・関数の変更を加えたときは型も再生成してコミットします。[Supabase の型生成](https://supabase.com/docs/guides/api/rest/generating-types)
