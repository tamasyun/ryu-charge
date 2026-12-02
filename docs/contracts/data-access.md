# データアクセスと認証の契約

画面部品からは `src/services/` を呼び出します。通常利用とデモで使うクライアントの選択は `src/lib/supabase.js` が担当し、DB や Storage は Supabase の権限と RLS に従って応答します。[Supabase クライアント](../../src/lib/supabase.js) · [DB と RLS](../system/database.md)

| 機能 | 呼び出し側の契約 | 実装 |
| --- | --- | --- |
| 建物・教室・設備 | 建物、教室、設備を文字列 ID で識別し、建物から教室と設備をたどる | [buildings.js](../../src/services/buildings.js) |
| レビュー | 教室 ID、1〜5 の評価、任意のコメントと写真を受け取る。編集では評価とコメントを変更する。DB が作成時の重複を `23505` で返した場合、投稿画面に投稿済みと表示する | [reviews.js](../../src/services/reviews.js) · [ReviewForm.jsx](../../src/components/reviews/ReviewForm.jsx) |
| 教室写真 | 教室 ID と選択した写真を受け取る。表示時は `storage_path` があれば同じオブジェクトの公開 URL を組み立てる | [RoomPhotos.js](../../src/services/RoomPhotos.js) |
| 教室の利用条件 | `save_room_access` に教室、曜日、時間、対象の学部・学科を渡す。編集時は既存投稿の ID を付ける | [roomAccess.js](../../src/services/roomAccess.js) |
| ニックネーム | 投稿者 ID と `profiles.id` を照合して表示名を取得する | [profiles.js](../../src/services/profiles.js) |

公開情報は未ログインでも閲覧できます。通常アカウントの投稿には大学メールでの認証とプロフィール設定が必要です。デモは匿名の読み取りクライアントとブラウザー内の保存先を使います。[デモアカウントの仕様](../specs/demo-account.md)

## アカウント削除 API

`delete-account` は本人の Bearer トークンを受け取り、`status` で削除状態、`verify` で本人のメール OTP、`delete` で確認証と最終確認を処理します。削除を開始した後の再試行では、既存の削除ジョブを使って処理を続けます。[削除ハンドラー](../../supabase/functions/delete-account/handler.js) · [復旧手順](../process/account-security.md#4-途中失敗復旧)
