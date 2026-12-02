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
| [`src/main.jsx`](../../src/main.jsx)、[`src/App.jsx`](../../src/App.jsx) | React の起動と、画面・選択・投稿フローの組み合わせ |
| [`src/components/`](../../src/components) | 地図、建物、教室、レビュー、写真、認証の画面部品 |
| [`src/hooks/`](../../src/hooks) | アカウントやレビュー集計の状態と取得処理 |
| [`src/services/`](../../src/services) | データの取得・保存、レビューや写真の投稿 |
| [`src/lib/`](../../src/lib) | Supabase クライアントと認証状態の保存 |
| [`src/demo/`](../../src/demo) | デモ用のデータ、認証、公開 API の読み取り |
| [`src/utils/`](../../src/utils)、[`src/config/`](../../src/config) | 画像処理、メール判定、地図マーカーの設定など |
| [`supabase/`](../../supabase) | DB マイグレーション、Auth・関数の設定、Edge Function |
| [`tests/`](../../tests) | Node.js、Vitest、Playwright を使うテスト |

画面はサービスを介してデータを取得・保存します。依存方向を画面からサービスへ揃え、共通の処理は `utils/` に置きます。画面部品固有の CSS は対応する部品の近くに、全体のレイアウトは `App.css` と `index.css` に置きます。[データアクセスの契約](../contracts/data-access.md) · [機能別に整理するときの依存関係](../design-docs/feature-dependencies.md)

## 初回読み込み

初回は地図、建物一覧、認証状態の確認に必要なコードを読み込みます。教室詳細、認証ダイアログ、投稿・編集フォーム、写真の全画面表示は、対応する画面を開いたときに読み込みます。画像処理は写真を選んだときに読み込みます。デモセッションの判定と通信制限は起動時から有効にし、デモの保存処理はログイン・セッション復元時、通常アカウントのパスキー処理は必要な操作時に読み込みます。[ビルドと配信](../process/development.md#バンドルの確認)

## 利用者の操作と通信

- 建物から教室を選び、コンセント、利用条件、レビュー、写真を閲覧できます。建物と教室の選択やフォームの表示は `App.jsx` が管理します。[地図・教室・コンセントの仕様](../specs/campus-and-rooms.md)
- 通常アカウントではメール OTP またはパスキーで認証します。ブラウザーで投稿ボタンを制御し、投稿の可否と整合性は Supabase 側の権限・RLS・制約で判定します。[アカウントの仕様](../specs/accounts.md) · [データベース](database.md)
- 写真はブラウザーで検証・変換して Storage に保存し、その後で DB の行を登録します。[レビューと写真の仕様](../specs/reviews-and-photos.md) · [写真投稿の処理フロー](../design-docs/photo-upload.md)
- デモでは本番の公開情報を読み取り、利用者が追加した内容を試用中のタブに保存します。[デモアカウント](../specs/demo-account.md)

## 認証と取得データの状態

`AuthProvider` が Supabase・デモ共通の認証イベントを購読します。画面は `useAuth` からユーザー、プロフィール、投稿可否を参照します。実際の書き込み権限は Supabase が判定します。

- TanStack Query はプロフィール、建物、レビューの一覧・評価集計・投稿済み確認、教室写真、利用条件を取得します。教室・建物の選択とフォーム入力は画面の状態として管理します。
- 取得結果はユーザー ID（未ログイン時は `null`）と取得対象で識別します。ログイン、ログアウト、アカウントの切り替え時は直前のユーザーの取得結果を破棄します。
- 保存や削除の後は、影響する取得結果を無効化します。表示中のデータを再取得し、閉じている画面は次に開いたときに取得します。デモでは画面への復帰時と表示中の1分間隔で公開情報を再取得します。
