# 琉CHARGE コードレビューへの対応まとめ

> ソースとテストへのリンクはレビュー時点の `e920416` を参照します。現在の構成は[リファクタリングの検証記録](2026-12-28-review-followup.md)を参照してください。

2026年12月8日。enPiT の外部講師が確認した `b763794` と、対応後の `main` の `e920416`（PR #45）を比較しました。項目番号は書面レビュー第9章に合わせています。口頭の提案と Docs as Code は統合記録を参照しました。[書面レビュー Issue #21](https://github.com/tamasyun/ryu-charge/issues/21) · [書面・口頭レビューの統合記録](https://docs.google.com/document/d/1pv2wTnX5KPaVopRAoHPgZSxQqH42ddpwvToohz4z_Ag/edit?tab=t.0) · [対応進捗](../internal/review-todo.md)

**優先項目15件（1〜14・5a）は実装と確認が揃いました。** DB の再構築手順と本番の適用履歴を揃え、大学メール限定の登録とレビューの一意性をサーバー側で保証しました。PR で自動テストを実行し、画面の初回読み込みと状態の持ち方を見直しました。React＋Vite の SPA、Supabase、Vercel の構成を継続しています。[採用理由](../decisions/0001-react-vite-spa.md) · [対応前後の差分](https://github.com/tamasyun/ryu-charge/compare/b763794...e920416)

| 確認先 | 結果 |
| --- | --- |
| 最新の `main` | lint、型チェック、単体83件・UI55件・DB8件・ブラウザー61件（計207件）、ビルドが成功。[GitHub Actions](https://github.com/tamasyun/ryu-charge/actions/runs/47990889893) |
| 本番 Supabase | マイグレーション監査は30件のうち27件一致、照合済みの本番固有の補正3件、未適用・不一致0件。12月8日の読み取り確認でも旧テーブルなし、レビューの重複0件、教室別集計の差分0件。[監査ログ](https://github.com/tamasyun/ryu-charge/actions/runs/47777265355) |
| 本番 Vercel | `e920416` の本番デプロイが成功。`/` と `/index.html` で CSP の強制ヘッダーと HTML の `Cache-Control: no-cache` を確認。現行配信で地図・教室写真・デモの投稿とログアウトも確認。[本番デプロイ](https://vercel.com/tamasyuns-projects/ryu-charge/8JPahEHw5Uv9G418zotxU4Xvfsam) |
| 実アカウント | 対応期間中に新規登録、メール認証、投稿画面への復帰、レビュー・教室写真の投稿、パスキーログイン、検証用アカウントの削除を確認。PR #45 の配信後に行った本番確認は上記の公開画面とデモ操作で、実アカウントの一連の操作は同じ配信後には再実行していません。[本番確認の記録](../internal/review-todo.md) |

## DB と認証で守る条件

### 1. リポジトリから DB を再構築できるようにした

レビュー時は、過去に本番で行った変更の一部が Git のマイグレーションに揃っていませんでした。空の環境で足りなかったテーブル・バケット・権限などを追加し、`seed.sql` に開発用の建物と教室を用意しました。写真 URL は DB 内の環境別設定を参照して検証します。

本番では実際のスキーマと履歴を照合しました。すでに反映されていた9件は履歴だけを補記し、本番の既存データを補正した3件は、内容のハッシュを照合して管理します。空のローカル環境では、それらの本番データ更新を実行しません。必要な権限調整を適用し、空の DB の再構築と SQL テスト25件も確認しました。[PR #24](https://github.com/tamasyun/ryu-charge/pull/24) · [PR #38](https://github.com/tamasyun/ryu-charge/pull/38) · [DB運用と履歴の内訳](../process/database-migrations.md)

### 2. 未使用の建物レビューを整理した

旧マイグレーションに残っていた `building_reviews` は、本番にはすでに存在しませんでした。再構築でも残らないよう削除をマイグレーションに明記しました。別の環境に既存データがあれば適用を停止します。現在の教室レビューは引き続き `room_reviews` で管理します。[削除マイグレーション](../../supabase/migrations/20261202063154_drop_unused_building_reviews.sql)

### 3. 大学メール限定の新規登録をサーバー側でも保証した

画面のメールアドレス判定に加え、Supabase Auth がアカウント作成前に呼ぶ Before User Created Hook をコードで管理しました。琉球大学のドメインとサブドメインを許可し、学外のアドレスは拒否します。メール確認を必須、匿名ログインを無効にする設定もローカルで再現できます。既存の本番フックに新しい関数定義を適用し、許可・拒否と実際の大学メールでの新規登録を確認しました。[フックの実装](../../supabase/migrations/20261202063647_enforce_university_email_signup.sql) · [認証設定](../../supabase/config.toml) · [運用手順](../process/account-security.md#新規登録のドメイン制限)

### 4. 1教室につき1ユーザー1レビューを保証した

本番にすでにあった `UNIQUE (room_id, user_id)` を Git のマイグレーションにも追加しました。同じ利用者が別タブから同時に投稿しても、DB が1件だけ受け付けます。DB の重複エラー `23505` は、画面で「この教室にはすでにレビューを投稿しています。」と案内します。[一意制約](../../supabase/migrations/20261202064620_enforce_one_review_per_room_and_user.sql) · [表示の実装](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/components/reviews/ReviewForm.jsx) · [PR #25](https://github.com/tamasyun/ryu-charge/pull/25)

## 開発と配信

### 5. PR と main への変更を自動で検証するようにした

GitHub Actions の `verify` で依存関係の準備、lint、型チェック、全テスト、ビルドを実行するようにしました。ブラウザーのインストールに時間がかかって中断した実行に対し、Chromium と WebKit を含む Playwright 公式イメージを使い、実行上限を30分にしました。チームで対応しやすいよう、PR の形式違反や失敗したチェックの案内を日本語にしました。本番マイグレーションの監査は別の読み取り専用ワークフローで定期実行します。[CIの実装](../../.github/workflows/ci.yml) · [定期監査](../../.github/workflows/migration-audit.yml) · [PR #23](https://github.com/tamasyun/ryu-charge/pull/23) · [PR #27](https://github.com/tamasyun/ryu-charge/pull/27)

### 5a. テストを目的別に分けた

`tests/unit` はロジック、`tests/ui` は画面部品、`tests/db` は SQL と権限、`tests/browser` はブラウザー上の操作を扱います。種類ごとの npm コマンドを追加したため、作業中は対象を絞って実行でき、CI では4種類をまとめて実行できます。Supabase を起動して検証する SQL テストは `supabase/tests` に置いています。[テストの実行手順](../process/development.md#テストとビルド) · [Supabase の SQL テスト](../../supabase/tests)

### 6. 最初に読み込む JavaScript を減らした

ログインや投稿のダイアログ、写真の全画面表示、画像変換、デモの保存処理を、必要な操作のときに読み込むようにしました。React・Leaflet・Supabase を分け、アプリ側の変更後も既存の依存ファイルをキャッシュから使いやすくしました。

12月8日に同じ環境で再計測すると、初回画面に必要な JavaScript の gzip 合計は約272.2 kBから231.3 kBへ約15%減りました。起動設定の検証後すぐに読み込む `App.jsx` も合計に含めています。デプロイ前から開いていたタブで旧ファイルが404になった場合は、同じビルドで一度だけ自動再読み込みし、それでも失敗した画面に手動の再読み込みを案内します。[PR #25](https://github.com/tamasyun/ryu-charge/pull/25) · [計測の再現手順](../reference/frontend-build.md#初回バンドルの計測) · [復帰テスト](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/tests/browser/bundleLoading.test.mjs)

### 7. 配信にセキュリティヘッダーを追加し、CSP を強制した

Vercel で CSP、`X-Content-Type-Options`、`Referrer-Policy` を返すようにしました。最初は Report-Only で地図、写真、Turnstile、メール認証、パスキーログインを確認し、同じポリシーを強制モードへ切り替えました。現在は本番の `/` と `/index.html` の両方で CSP が強制されます。[PR #28](https://github.com/tamasyun/ryu-charge/pull/28) · [PR #44](https://github.com/tamasyun/ryu-charge/pull/44) · [配信設定](../../vercel.json)

### 8. 評価は DB で集計し、画像をキャッシュしやすくした

教室別の評価を表示するためにレビュー行をまとめて取得していた処理を、DB で件数と評価合計を返す `room_review_overview` に切り替えました。画面は合計から平均を計算します。集計ビューには呼び出し元の読み取り権限が適用されます。

新規アップロードには1年のキャッシュ期間を指定しました。本番で教室写真とレビュー写真をそれぞれ表示・拡大し、画像のレスポンスで `Cache-Control: public, max-age=31536000` を確認しました。この値は新規アップロード時の設定です。[PR #29](https://github.com/tamasyun/ryu-charge/pull/29) · [PR #30](https://github.com/tamasyun/ryu-charge/pull/30) · [集計ビュー](../../supabase/migrations/20261202144401_add_room_review_overview.sql) · [アップロードの実装](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/services/photoUpload.js)

## 画面の構造と使い方

### 9. 認証とデータ取得の状態を整理した

認証の購読を `AuthProvider` にまとめ、各画面が同じユーザー・プロフィール・投稿可否を参照するようにしました。建物、レビュー、教室写真、利用条件などは TanStack Query が取得結果を管理します。投稿や削除の後は関係するデータを取り直し、アカウントが変わったときは直前の利用者のデータを破棄します。フォーム内の入力値は各フォームが管理します。[PR #31](https://github.com/tamasyun/ryu-charge/pull/31) · [認証と取得データの設計](../system/architecture.md#認証と取得データの状態)

### 10. 通常利用とデモの保存先を分けた

同じ画面を使い、取得・保存を始める時点で通常利用かデモかを決めます。通常利用の投稿は Supabase に保存し、デモは匿名で公開情報を読み、試用時の変更をそのタブに保存します。ダミーアカウントは引き続き通常のログイン画面から利用でき、デモ用のパスキーとメールアドレスの記憶は廃止しました。ログアウトするとそのタブの試用データを消去します。本番配信でもデモ投稿時の Supabase への書き込みが0件だったことを確認しました。[PR #36](https://github.com/tamasyun/ryu-charge/pull/36) · [デモの仕様](../specs/demo-account.md) · [保存先の選択](../contracts/data-access.md#通常利用とデモの保存先)

### 11. 教室への直リンクを作り、App.jsx の責務を減らした

```mermaid
flowchart TB
    App["App.jsx<br/>各ファイルをつないで画面を組み立てる"]

    App --> Auth["認証・アカウント<br/><br/>AuthProvider.jsx<br/>useAccountDialogs.js<br/>usePostingIntent.js"]

    App --> Campus["建物・教室・パネル<br/><br/>useCampusSelection.js<br/>useCampusBuildings.js<br/>useCampusPanel.js"]

    App --> Posts["投稿・レビュー・写真<br/><br/>useBuildingPosts.js<br/>useCampusReviews.js<br/>useRoomPhotos.js"]

    App --> Demo["デモの自動更新<br/><br/>useDemoCampusRefresh.js"]

    App --> View["画面の表示<br/><br/>AppHeader.jsx<br/>AccountDialogs.jsx<br/>CampusLayout.jsx<br/>CampusDetails.jsx"]
```

建物と教室の選択を `?building=…&room=…` に反映し、共有リンクや再読み込み、ブラウザーの戻る・進むで選択を復元します。未ログインで「ログインして投稿」を押した場合は、認証前に選んだ投稿フォームに戻ります。

最新の PR #45 では、建物の取得、パネル、投稿、レビュー、写真、認証ダイアログを機能ごとのフック・画面部品へ移しました。`App.jsx` は画面の組み合わせと操作のつなぎを担当し、レビュー時の617行から217行になりました。[PR #33](https://github.com/tamasyun/ryu-charge/pull/33) · [PR #45](https://github.com/tamasyun/ryu-charge/pull/45) · [各機能の担当](../system/architecture.md#認証と取得データの状態)

### 12. TypeScript をデータアクセスから導入した

ローカルの Supabase DB から公開スキーマの型を生成し、通常用・公開読み取り用のクライアントに共通で適用しました。投稿者名を取得するサービスも TypeScript 化し、CI に `npm run typecheck` を追加しました。新しい型は DB の変更時に再生成できます。[PR #32](https://github.com/tamasyun/ryu-charge/pull/32) · [生成した型](https://github.com/tamasyun/ryu-charge/blob/e9204167d3547cd39d16496e14d74b5ffbf9d0c2/src/lib/database.types.ts) · [型の再生成手順](../reference/postgresql-and-migrations.md#supabase-の型を生成する)

### 13. アカウント削除を新しい Supabase API キーに移行した

`delete-account` の実行環境で、再認証用の publishable キーと管理処理用の secret キーを分けました。関数内で利用者のトークンを検証し、削除前のメール再認証を行います。本番だけに適用する許可オリジンの既定値を追加し、配備後に許可外のオリジンと未ログインのリクエストが拒否されること、検証用アカウントを削除できることを確認しました。

実地確認では、ログイン用のコードを送った直後に削除用コードを要求すると Supabase の送信間隔にかかることも分かりました。削除画面に残り時間を表示し、いつ再試行できるかを案内するようにしました。[PR #34](https://github.com/tamasyun/ryu-charge/pull/34) · [PR #37](https://github.com/tamasyun/ryu-charge/pull/37) · [PR #43](https://github.com/tamasyun/ryu-charge/pull/43) · [削除処理と復旧方法](../process/account-security.md#3-delete-account-edge-function)

### 14. エラー時の案内と削除確認を整理した

起動時に環境変数を検証し、不足している設定名を画面に表示します。描画に失敗した場合は Error Boundary が案内を表示して再表示できるようにしました。投稿削除の確認とデモ案内は Base UI のダイアログを使い、キャンセルや Esc、フォーカスの復帰も扱います。[PR #35](https://github.com/tamasyun/ryu-charge/pull/35) · [起動時のエラーと削除確認](../reference/frontend-build.md#起動時のエラーと削除確認)

## 優先項目に加えて行ったこと

- **Docs as Code**（統合記録 §8.1）。日本語の `docs/` を正本とし、仕様、設計判断、運用手順を用途別に整理しました。`reference/` には琉CHARGEに必要な技術仕様や使い方を記述しました。Issue・PR テンプレート、チームの開発手順、AI が扱う際のルールも追加しました。[PR #26](https://github.com/tamasyun/ryu-charge/pull/26) · [ドキュメント索引](../index.md) · [共同開発ガイド](../../CONTRIBUTING.md)
- **小規模な技術改善**（書面 §3.1・§4.7・§7.4・§8.4）。Supabase SDK の認証保存キーを明示し、投稿済み確認にログイン済みのユーザー ID を渡します。画面幅の購読を `useSyncExternalStore` に移行し、レビュー一覧のスタイルを CSS に分けました。配信で必要な接続先への事前接続を追加し、対応 Node.js を24以上と明記しました。[PR #41](https://github.com/tamasyun/ryu-charge/pull/41) · [PR #42](https://github.com/tamasyun/ryu-charge/pull/42) · [対応 Node.js](../../package.json)

## 引き続き検討すること

| 元の提案 | 現在の位置づけ |
| --- | --- |
| 階ごとに教室を見やすくする、地図を使わずに探せる一覧を用意する（統合記録 §9.1・§9.2） | 既存の建物一覧と教室の階数表示を利用できます。階ごとの一覧とジャンプ、地図から独立した絞り込み一覧は検討中です。 |
| 投稿に迷わない入口と反映の見せ方（統合記録 §9.3） | 投稿しようとした教室へ認証後に戻る動作と、投稿後に表示を更新する処理を改善しました。投稿入口自体の見直しと利用者別の評価が残っています。 |
| 権限や制限の見直し（書面 §4.6・§4.7） | `SECURITY DEFINER` 関数の配置、書き込み条件やレート制限、削除関数のゲートウェイ認証・本文サイズ、Storage 側の画像メタデータの扱いは引き続き検討します。 |
| 地図タイルと開発環境（書面 §7.4・§8.4） | タイル提供元の設定化や切り替え、地図の再描画は検討中です。12月8日の `npm audit --omit=dev` は0件で、開発依存を含めると5件の指摘がありました。開発依存の対応とアプリのバージョン管理は今後の作業です。 |

追加提案の進捗はチームの Todo で管理します。[口頭レビューのUX提案とその他の検討項目](../internal/review-todo.md#口頭レビューの-ux-提案)
