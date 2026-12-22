# データベース

テーブル、制約、RLS ポリシーの定義は [`supabase/migrations/`](../../supabase/migrations) にあります。

## データの関係

| テーブル | 用途 |
| --- | --- |
| `buildings` → `rooms` → `outlets` | 建物の位置、教室の階・場所、コンセント設備 |
| `room_reviews` | 教室の評価、任意のコメントと写真、投稿者。教室 ID と投稿者 ID の組を一意にする |
| `review_likes` | レビュー ID と Auth ユーザー ID の組が主キー。どちらかの削除に連動して削除 |
| `room_photos` | 教室写真の Storage パスと投稿者 |
| `academic_units`、`room_access_posts`、`room_access_audiences` | 学部・学科などの一覧、教室の利用条件投稿と旧対象所属。新しい時間帯配列の DB 定義は [更新準備手順](../process/weekly-room-access-migration.md) を参照 |
| `profiles` | Auth ユーザーに対応する公開ニックネームと所属学部。`faculty_id` は `academic_units.id` を参照 |
| `account_private` のテーブル | 初回パスキー登録、アカウント削除の状態、許可する写真 URL のオリジン |

## 認証と RLS

Supabase Auth がメール OTP とパスキーを扱います。新規登録時に Before User Created Hook が大学メールのドメインと所属学部を確認します。既存のプロフィールは学部未設定（`NULL`）を許容し、本人がプロフィールを作成・更新するときは RLS で `parent_id IS NULL` の学部を必須にします。[学部のマイグレーション](../../supabase/migrations/20261215064438_require_signup_faculty.sql) · [認証・アカウント設定](../process/account-security.md)

公開情報の閲覧と、認証が必要な投稿を RLS と DB の権限で扱います。投稿時には、対象に応じて大学メール、プロフィール、投稿者、有効なセッションを検証します。編集や削除の所有者条件と期限は操作ごとに定義しています。[DB マイグレーション](../../supabase/migrations)

## Storage

Storage は `review-images` と `room-photos` を使用します。両方とも公開画像の閲覧に使い、アップロードは 5 MiB までの JPEG・PNG・WebP を対象にします。投稿時に許可する写真 URL のオリジンは `account_private.photo_storage_settings` で管理します。

[DB マイグレーションの運用手順](../process/database-migrations.md)

## レビューへのいいね

アプリ配信前に[いいねのマイグレーション](../../supabase/migrations/20261222062545_review_likes.sql)を適用します。個別の行は本人だけが参照・削除できます。追加時は DB が `auth.uid()` を設定し、有効なセッション、大学メール、所属学部、レビューの投稿者が本人以外であることを検証します。

公開レビューの合計を取得するため、`review_like_counts(p_room_id)` は `SECURITY DEFINER` と空の `search_path` を使います。指定教室でいいねのあるレビューの ID、件数、呼び出し本人のいいねの有無だけを返します。レビューを非公開にする場合はこの関数にも公開条件を追加してください。

## レビュー評価の集計

教室一覧は `public.room_review_overview` から教室ごとのレビュー件数と得点合計を取得します。画面では合計を件数で割り、小数1桁で表示します。デモでは公開レビューの集計に端末内のレビューを加えます。ビューは `security_invoker = true` を指定しているため、呼び出したロールの権限と RLS が集計対象に適用されます。マイグレーション未適用の環境では、アプリが従来どおり個別のレビューを集計します。[集計のマイグレーション](../../supabase/migrations/20261202144401_add_room_review_overview.sql) · [PostgreSQL のビュー仕様](https://www.postgresql.org/docs/17/sql-createview.html)

## 変更リクエスト

`admins` は本人の管理者登録だけを読み取れます。`change_requests` と `request_photos` は申請者本人・管理者のみ読み取り可能で、一般クライアントからの直接書き込みを禁止します。申請と状態変更は `submit_change_request`、`resolve_change_request` がログイン状態、大学メール、学部、権限、対象と状態を検査します。写真は非公開の別テーブルにデータURLで保存し、一覧には含めません。通知キュー `account_private.request_mail` の取得と送信済み処理はサービス専用 RPC で行います。[変更リクエストの仕様と運用](../specs/change-requests.md)
