# 曜日別利用時間の DB 更新準備（#54）

本番には未適用。学部プロフィールのマイグレーションを前提とする。
SQL は [提案ファイル](../../supabase/proposals/weekly_room_access.sql) に保存している。
Supabase CLI が利用できる開発環境で既存のマイグレーション運用に従い、次のコマンドで新規ファイルを生成して内容を移す。

```sh
supabase migration new weekly_room_access
migration=$(find supabase/migrations -name '*_weekly_room_access.sql' -print)
# 一致するファイルが今回新規生成した1件であることを確認
cp supabase/proposals/weekly_room_access.sql "$migration"
supabase db reset
supabase test db
npm run test:db
npm run lint
npm run typecheck
npm test
npm run build
```

旧投稿と旧対象所属は保持する。新規投稿は公開プロフィールの学部を参照し、従来の対象所属は絞り込みに使わない。既存アプリの旧書き込み API は使用できなくなるため、DB 更新と新しいアプリのリリースは同時に行う。アプリの旧 DB 読み取りは維持するが、通常アカウントの新形式の保存には DB 更新が必要。

検証では、複数人の同じ教室への投稿、区間ごとの時刻、編集・削除の所有者制限、未ログイン・学部未設定の書き込み拒否、旧投稿の読み替えを確認する。実プロジェクトの適用は別途承認を得て行う。
