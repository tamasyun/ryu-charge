# コードレビュー対応 Todo

更新日 2026-12-02。優先順位はレビューの順番に合わせています。[コードレビューの記録と出典](../log/2026-12-01-code-review.md#レビュー資料)

**PR #23〜#27 は `main` に取り込み済みです。** 本番 DB の履歴照合など、反映後の確認は各項目に記録しています。

- CI・テスト整理は [PR #23](https://github.com/tamasyun/ryu-charge/pull/23) で確認します。
- Supabase の再構築・Auth Hook・一意制約は [PR #24](https://github.com/tamasyun/ryu-charge/pull/24) で確認します。
- 投稿画面・バンドル分割は [PR #25](https://github.com/tamasyun/ryu-charge/pull/25) で確認します。テスト配置は #23 を前提にします。
- 技術資料・共同開発ガイドは [PR #26](https://github.com/tamasyun/ryu-charge/pull/26) で確認します。変更後の画面・テスト・マイグレーションを参照するため、先に #23・#24・#25 を取り込みます。

作業を終えた行にチェックを付け、PR や検証結果があればその行に追記します。項目の見出しは、実装・検証と必要な反映が揃った時点でチェックします。

## 優先項目

- [ ] **1. DB をリポジトリから再構築する**
  - [x] 不足していたテーブル・権限・バケットをマイグレーションで補い、空のローカル DB とサンプルデータを再構築する。
  - [x] 写真 URL の許可オリジンを環境ごとに設定し、両バケットでアップロード・参照・削除を確認する。
  - [ ] 本番と Git の履歴を個別に照合する。11月24日の Git 側4件は、本番に対応する定義がある一方で履歴表に載っていない。本番の履歴にだけあるデータ補正3件も確認する。
  - [ ] 正式な履歴との重複を確認し、旧提案 SQL `harden_university_insert_policies.sql` と `photo_storage_recovery_proposal.sql` を整理する。
  - [ ] PR の取り込みと、必要な本番マイグレーションの適用を確認する。[DB の運用](../process/database-migrations.md)

- [ ] **2. 未使用の `building_reviews` を削除する**
  - [x] 本番にテーブルが存在しないことを確認する。
  - [x] ローカル再構築で空のレガシーテーブルを削除する。テーブルがなければそのまま完了し、既存データがあれば保持して適用を止めることを確認する。
  - [x] 削除マイグレーションを `main` に取り込む。[削除マイグレーション](../../supabase/migrations/20261202063154_drop_unused_building_reviews.sql)

- [ ] **3. 大学メール限定登録を Supabase Auth で保証する**
  - [x] 本番の Before User Created Hook が有効で、メール確認が必須、匿名ログインが無効であることを確認する。
  - [x] フックの関数・実行権限・ローカルの有効化設定を Git で管理する。ローカルの登録 API で大学メールの許可、学外・類似ドメインの拒否、メール＋パスワード経由の学外登録の拒否を確認する。
  - [ ] 新しい関数定義を本番に適用し、必要な登録経路を確認する。[登録時のドメイン制限](../process/account-security.md#新規登録のドメイン制限)

- [ ] **4. 1教室につき1ユーザー1レビューを保証する**
  - [x] 本番で `UNIQUE (room_id, user_id)` が有効で、同じ教室・投稿者の重複が0件であることを確認する。
  - [x] 一意制約をマイグレーションに追加し、同時投稿で1件だけ保存されることを確認する。
  - [x] 重複エラー `23505` を「この教室にはすでにレビューを投稿しています。」に変換して、投稿画面で確認する。
  - [ ] 変更を `main` に取り込み、投稿画面の変更が本番に配信されたことを確認する。[一意制約](../../supabase/migrations/20261202064620_enforce_one_review_per_room_and_user.sql) · [投稿画面](../../src/components/reviews/ReviewForm.jsx)

- [ ] **5. GitHub Actions の CI を追加する**
  - [x] PR と `main` への push で、lint・全テスト・ビルドを実行するワークフローを追加する。Ubuntu 24.04 のローカルコンテナで全198件の通過を確認する。
  - [x] 本番の適用履歴を週1回読み取り専用で照合するワークフローを追加する。
  - [x] CI 用のドラフト PR を作成する。[PR #23](https://github.com/tamasyun/ryu-charge/pull/23)
  - [x] GitHub 上で CI が成功した。[PR #23 の初回 CI](https://github.com/tamasyun/ryu-charge/actions/runs/46839557745)
  - [x] PR と CI の日本語案内を追加し、GitHub 上の運用チェックと通常の CI が成功した。[PR #27](https://github.com/tamasyun/ryu-charge/pull/27)
  - [ ] `SUPABASE_ACCESS_TOKEN` と `SUPABASE_PROJECT_REF` を GitHub Actions に設定し、履歴照合の初回実行を確認する。[CI と定期照合](../process/development.md#ci-と配信)

- [ ] **5a. テストを種類別に整理する**
  - [x] 既存のテスト28ファイルを `unit`・`ui`・`db`・`browser` に移し、個別コマンドを追加する。
  - [x] Ubuntu の Node.js 24 環境で `npm test` の全198件とビルドの通過を確認する。[テストの実行手順](../process/development.md#テストとビルド)
  - [ ] PR の CI で4種類が実行されることを確認する。

- [ ] **6. バンドルを分割する**
  - [x] 教室詳細、認証・アカウント設定、フォーム、全画面写真、画像変換、デモの保存処理を操作時に読み込む。
  - [x] React、Leaflet、Supabase を分割する。アプリの文言だけを変更したビルドで、3つのファイル名が維持されることを確認した。
  - [x] 本番向けビルドの初回 JavaScript 合計を gzip で 275.3 kB から 218.7 kB に削減した（約21%）。[配信とバンドルの確認](../process/development.md#バンドルの確認)
  - [x] ローカルで新旧ビルドを切り替え、古いファイルが 404 を返すと自動で再読み込みして新しいログイン画面を開けることを確認した。同じビルドで再度失敗した場合の手動復帰もテストした。[ブラウザーテスト](../../tests/browser/bundleLoading.test.mjs)
  - [x] Node.js 24 の Ubuntu 24.04 環境で lint、全199テスト、ビルドが通過した。
  - [ ] Vercel への反映後に HTML のキャッシュヘッダーと、古いタブからの復帰を確認する。

- [ ] **7. セキュリティヘッダーを追加する**
  - [x] Vercel に Report-Only の CSP、MIME 型と Referer の設定を追加する。[確認手順](../reference/security-headers.md)
  - [ ] プレビューで地図・写真・認証の通信先を確認してから、強制モードへの移行を判断する。

- [ ] **8. 評価の集計と画像配信を改善する**
  - [x] DB で教室ごとのレビュー件数・評価合計を集計し、権限と集計結果をテストする。[PR #29](https://github.com/tamasyun/ryu-charge/pull/29)
  - [x] 新規画像のキャッシュ期間を1年に延ばし、アップロード・削除をテストする。[PR #30](https://github.com/tamasyun/ryu-charge/pull/30)
  - [ ] 本番 DB に集計ビューを適用し、表示件数と平均評価、新規画像の配信ヘッダーを確認する。

- [ ] **9. 認証とデータ取得の状態を整理する**
  - [x] 認証イベントを1か所で購読し、ユーザー、プロフィール、投稿可否を共有する。
  - [x] TanStack Query で建物・レビュー・写真・利用条件の取得と再取得を管理する。[認証と取得データの状態](../system/architecture.md#認証と取得データの状態)
  - [ ] プレビューで実際の大学メールによる認証と投稿を確認する。

- [x] **10. 本番とデモのデータアクセスを整理する**
  - [x] ダミーアカウントのパスキーとメールアドレスの記憶を廃止し、ログアウトでタブの試用データを消去する。[デモの仕様](../specs/demo-account.md)
  - [x] 操作の開始時に保存先を選び、デモの読み取り・保存範囲を検証する。[データアクセスの契約](../contracts/data-access.md#通常利用とデモの保存先)
  - [x] デモログイン後に選択中の教室の投稿フォームに戻り、レビュー保存後に同じ画面で結果を表示する。

- [ ] **11. `App.jsx` を分割し、建物と教室を URL で開けるようにする**
  - [x] URL から建物・教室の選択を復元する。地図・詳細パネルとヘッダーを別コンポーネントにする。
  - [x] 再読み込み、ブラウザーの戻る・進む、認証後の投稿画面への復帰をテストする。[建物と教室のリンク](../specs/campus-and-rooms.md#建物と教室をリンクで開く)

- [ ] **12. TypeScript と Supabase の型生成を段階的に導入する**
  - [x] ローカル DB から公開スキーマの型を生成し、両方の Supabase クライアントで使う。
  - [x] 投稿者名のサービスを TypeScript に移行し、CI に型チェックを追加する。[型の再生成手順](../reference/postgresql-and-migrations.md#supabase-の型を生成する)

- [ ] **13. Edge Function の API キーを移行する**
  - [x] `delete-account` を publishable／secret キーに移行し、ローカル Supabase で再認証・削除と未認証時の拒否を確認する。
  - [ ] 配備後に検証用アカウントで削除フローを確認する。[配備手順](../process/account-security.md#3-delete-account-edge-function)

- [ ] **14. エラー時の表示とダイアログを整える**
  - [x] Error Boundary を追加し、画面の描画エラーから復帰できることを確認する。
  - [x] 必須環境変数の不足を読みやすく表示する。
  - [x] デモの案内と投稿の削除確認を Base UI ダイアログに置き換える。[起動時のエラーと削除確認](../reference/frontend-build.md#起動時のエラーと削除確認)

## 口頭レビューの UX 提案

- [ ] 教室一覧を階別にまとめ、階への移動と写真・設備情報の確認を容易にする。
- [ ] 地図を使わずに建物・教室・設備を探せる一覧モードを検討する。
- [ ] 写真・設備・教室の投稿入口と、投稿後の反映を分かりやすくする。

## そのほかの検討項目

- [ ] `SECURITY DEFINER` 関数の配置と実行権限を確認し、公開ロールの実行制限をテストする。
- [ ] 更新・削除時の大学メール／プロフィール条件と、投稿のレート制限を検討する。
- [ ] `delete-account` のゲートウェイ側 JWT 検証と本文サイズ制限を検討する。
- [ ] Storage に保存される写真のメタデータについて、サーバー側で保証する範囲を決める。
- [ ] 認証の保存キーを SDK に明示し、投稿済み確認には既存のユーザー ID を活用する。
- [ ] OpenStreetMap タイルの設定化と代替提供元、地図マーカーの再描画を検討する。
- [ ] 開発依存の監査、対応 Node バージョンの明示、長い行やインラインスタイルの整理を検討する。
- [x] Turnstile と Playwright の導入手順を記載する。[Turnstile](../process/account-security.md#turnstile) · [Playwright](../process/development.md#テストとビルド)
