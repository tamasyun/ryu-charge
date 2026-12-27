# システム構成

琉CHARGE は、琉球大学内でコンセントを利用できる場所を探す Web アプリケーションです。React と Vite で SPA をビルドし、Vercel で静的に配信します。地図の描画と操作は Leaflet、背景タイルの取得は OpenStreetMap が担います。

```mermaid
flowchart LR
    Vercel["Vercel の静的配信"] --> Web["ブラウザーの React SPA"]
    Web --> Tiles["OpenStreetMap の地図タイル"]
    Web --> Auth["Supabase Auth"]
    Web --> Data["Supabase Data API"]
    Web --> Storage["Supabase Storage"]
    Web --> Delete["delete-account Edge Function"]
    Data --> DB["PostgreSQL と RLS"]
    Delete --> Auth
    Delete --> Storage
    Delete --> DB
```

## ディレクトリ

| 場所 | 役割 |
| --- | --- |
| [`src/main.tsx`](../../src/main.tsx) と [`src/App.tsx`](../../src/App.tsx) | 起動・マウントとルートの構成 |
| [`src/app/`](../../src/app) | Provider、初期化、画面の組み合わせ、機能間の遷移 |
| [`src/features/`](../../src/features) | 機能ごとの画面・CSS・フック・API・型・テスト |
| [`src/data/`](../../src/data) | Supabase の接続と投稿者取得、デモのデータ・通信制限、複数機能が使う画像変換と Worker |
| [`src/shared/`](../../src/shared) | 共通 UI・フック・生成 DB 型・共通処理。機能への依存は禁止 |
| [`supabase/`](../../supabase) | DB マイグレーション、Auth・関数の設定、Edge Function |
| [`tests/`](../../tests) | Node.js、Vitest、Playwright を使うテスト |

機能をまたぐ処理はアプリ側で組み合わせます。画面部品固有の CSS は対応する部品の近くに、全体のレイアウトは `App.css` と `index.css` に置きます。[データアクセスの契約](../contracts/data-access.md) · [機能の依存関係と追加・削除](../design-docs/feature-dependencies.md)

`CampusScreen` がレビューの集計・一覧・編集を教室画面に渡します。`CampusLayout` は詳細と編集の描画先にそれぞれ同じポータルを使い、画面幅が変わってもフォームを再作成しません。デモのレビュー操作も reviews が持ち、共通の保存先・参照整合性は data で扱います。

## 初回読み込み

初回は地図、建物一覧、認証状態の確認に必要なコードを読み込みます。教室詳細、認証ダイアログ、投稿・編集フォーム、写真の全画面表示は、対応する画面を開いたときに読み込みます。画像処理は写真を選んだときに読み込みます。デモセッションの判定と通信制限は起動時から有効にし、デモの保存処理はログイン・セッション復元時、通常アカウントのパスキー処理は必要な操作時に読み込みます。[ビルドと配信](../process/development.md#バンドルの確認)

## 利用者の操作と通信

- 建物から教室を選び、コンセント、利用条件、レビュー、写真を閲覧できます。選択中の建物と教室は URL に反映します。履歴移動時には未保存の編集を確認したうえで、選択とパネルをまとめて更新します。`useCampusNavigation` と `useCampusPosting` は選択変更時にパネルやフォームを切り替え、ログイン後は元の投稿画面へ戻します。[地図・教室・コンセントの仕様](../specs/campus-and-rooms.md)
- 通常アカウントではメール OTP またはパスキーで認証します。ブラウザーで投稿ボタンを制御し、投稿の可否と整合性は Supabase 側の権限・RLS・制約で判定します。[アカウントの仕様](../specs/accounts.md) · [データベース](database.md)
- 写真はブラウザーで検証・変換して Storage に保存し、その後で DB の行を登録します。[レビューと写真の仕様](../specs/reviews-and-photos.md) · [写真投稿の処理フロー](../design-docs/photo-upload.md)
- デモでは本番の公開情報を読み取り、利用者が追加した内容を試用中のタブに保存します。[デモアカウント](../specs/demo-account.md)

## 認証と取得データの状態

`AuthProvider` が Supabase・デモ共通の認証イベントを購読します。画面は `useAuth` からユーザー、プロフィール、投稿可否を参照します。実際の書き込み権限は Supabase が判定します。

- TanStack Query はプロフィール、建物、レビューの一覧・評価集計・投稿済み確認、教室写真、利用条件を取得します。フォームの入力値や入力エラーは各フォームが持ちます。
- 取得結果はユーザー ID（未ログイン時は `null`）と取得対象で識別します。ログイン、ログアウト、アカウントの切り替え時は直前のユーザーの取得結果を破棄します。投稿や削除の完了時は処理開始時のセッションと照合し、切り替え前の成功・失敗が新しい利用者の画面に反映されることを防ぎます。
- 保存や削除の後は、影響する取得結果を無効化します。表示中のデータを再取得し、閉じている画面は次に開いたときに取得します。デモでは画面への復帰時と表示中の1分間隔で公開情報を再取得します。

| 処理 | 担当 |
| --- | --- |
| URL の読み書きと建物・教室の取得 | [`useCampusSelection`・`useCampusHistory`](../../src/features/campus/useCampusSelection.ts) と [`useCampusBuildings`](../../src/features/campus/useCampusBuildings.ts) |
| モバイルのシートと PC の詳細パネル | [`useCampusPanel`](../../src/features/campus/useCampusPanel.ts) と [`CampusLayout`](../../src/features/campus/CampusLayout.tsx) |
| 認証ダイアログと投稿先の復元 | [`useAccountDialogs`](../../src/features/account/useAccountDialogs.ts) が開閉とフォーカスを、[`usePostingIntent`](../../src/app/usePostingIntent.ts) がログイン前に選んだ投稿先を保持する |
| 教室・コンセント・利用条件の投稿 | [`useBuildingPosts`](../../src/features/campus/useBuildingPosts.ts) が追加フォームの状態と保存・再取得を扱う |
| レビュー | [`useCampusReviews`](../../src/features/reviews/useCampusReviews.ts) が評価集計、編集画面の状態、保存後のキャッシュ更新を扱う |
| 教室写真 | [`useRoomPhotos`](../../src/features/photos/useRoomPhotos.ts) が取得、アップロードの進捗と重複防止、キャッシュ更新を扱う |
