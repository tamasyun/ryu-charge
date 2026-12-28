# データアクセスと認証の契約

画面部品とフックは、各機能の API モジュールを呼び出します。通常利用とデモで使うクライアントの選択は `src/data/supabase.ts` が担当し、DB や Storage は Supabase の権限と RLS に従って応答します。[Supabase クライアント](../../src/data/supabase.ts) · [DB と RLS](../system/database.md)

| 機能 | 呼び出し側の契約 | 実装 |
| --- | --- | --- |
| 建物・教室・設備 | 建物、教室、設備を文字列 ID で識別し、建物から教室と設備をたどる | [buildings.ts](../../src/features/campus/buildings.ts) |
| いいね | 教室 ID を指定して GET で `review_like_counts` を呼ぶ。結果にないレビューは0件。追加・取消はレビュー ID だけを指定し、追加時の重複（`23505`）は登録済みとして再取得する | [reviewLikes.ts](../../src/features/reviews/reviewLikes.ts) |
| レビュー | 教室 ID、1〜5 の評価、任意のコメントと写真を受け取る。編集では評価とコメントを変更する。DB が作成時の重複を `23505` で返した場合、投稿画面に投稿済みと表示する | [reviews.ts](../../src/features/reviews/reviews.ts) · [ReviewForm.tsx](../../src/features/reviews/ReviewForm.tsx) |
| 教室写真 | 教室 ID と選択した写真を受け取る。表示時は `storage_path` があれば同じオブジェクトの公開 URL を組み立てる | [RoomPhotos.ts](../../src/features/photos/RoomPhotos.ts) |
| 教室の利用条件 | 教室 ID と時間帯配列（曜日、利用可否、開始・終了分）を渡す。編集時は既存投稿 ID を付ける。DB が更新時刻を設定し、所属は投稿者の公開プロフィールを参照する | [roomAccess.ts](../../src/features/room-access/roomAccess.ts) |
| 公開プロフィール | 投稿者 ID ごとに `profiles.nickname` と `faculty_id` が参照する `academic_units.name` をまとめて取得し、投稿に `author_nickname` と `author_faculty` を付ける | [profiles.ts](../../src/data/profiles.ts) |

新規登録時の `user_metadata.faculty_id` は、メール確認後のプロフィール作成時の初期値です。既存アカウントの選択と変更は `profiles.faculty_id` に保存します。ログイン中の現在値は `useAuth().profile` の `faculty_id` と `faculty.name` で参照します。[アカウント処理](../../src/features/account/account.ts)

公開情報は未ログインでも閲覧できます。通常アカウントの投稿には大学メールでの認証とプロフィール設定が必要です。デモは匿名の読み取りクライアントとタブ内の保存先を使います。[デモアカウントの仕様](../specs/demo-account.md)

## 通常利用とデモの保存先

サービスは操作の開始時に `getDataAccess()` を使い、使用するクライアントと、必要な場合はその時点のデモアカウントを取得します。建物、教室写真、レビュー、利用条件のサービスは、取得したクライアントを後続の処理にも渡します。デモでは公開データを匿名で読み取り、変更分だけを `sessionStorage` に保存します。途中でログアウトした場合は、取得結果や写真の変換結果を破棄します。[実装](../../src/data/supabase.ts)

タブを独立して開くと保存領域が分かれます。ブラウザーが既存タブの状態をコピーして開く場合は、最初の内容が複製されることがあります。その後の変更やログアウトはタブごとに独立します。[セッションストレージの動作](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage)

## アカウント削除 API

`delete-account` は本人の Bearer トークンを受け取り、`status` で削除状態、`verify` で本人のメール OTP、`delete` で確認証と最終確認を処理します。削除を開始した後の再試行では、既存の削除ジョブを使って処理を続けます。[削除ハンドラー](../../supabase/functions/delete-account/handler.ts) · [復旧手順](../process/account-security.md#4-途中失敗復旧)

[クライアント](../../src/features/account/accountDeletion.ts)では応答を `unknown` で受け、成功時にも以下の値を確認します。

| 操作 | 必要な応答 |
| --- | --- |
| status | `pending` が真偽値 |
| verify | `proof` が小文字の16進数64文字 |
| delete | `deleted` が真偽値の `true` |

欠落・型違い・未完了の応答から削除成功を通知しません。セッション無効時は再ログインして削除状態を確認するよう案内します。削除後のローカルログアウトは SDK が別の利用者に切り替わっていれば中止し、終了時の保存値が開始時と変わっていた場合は手動消去しません。[セッション処理](../../src/data/supabase.ts) · [切り替え時のテスト](../../src/data/deletedSession.test.ts)
