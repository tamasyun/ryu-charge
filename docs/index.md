# 琉CHARGE ドキュメント

このディレクトリが、琉CHARGE の仕様・設計・運用手順の正本です。

チーム開発に参加するときは [共同開発ガイド](../CONTRIBUTING.md)、環境の準備には [開発・テスト・デプロイ](process/development.md)、レビュー対応には [コードレビュー対応 Todo](internal/review-todo.md) を開いてください。

| ディレクトリ | 資料 |
| --- | --- |
| `system/` システム構成 | [全体構成](system/architecture.md) · [DB・RLS・Storage](system/database.md) |
| `specs/` 機能仕様 | [地図・教室・コンセント](specs/campus-and-rooms.md) · [レビューと写真](specs/reviews-and-photos.md) · [アカウント](specs/accounts.md) · [変更リクエスト](specs/change-requests.md) · [デモアカウント](specs/demo-account.md) |
| `contracts/` インターフェース | [データアクセスと認証の契約](contracts/data-access.md) |
| `design-docs/` 詳細設計 | [配色の管理](design-docs/colors.md) · [写真投稿の処理フロー](design-docs/photo-upload.md) · [機能の依存関係・追加・削除](design-docs/feature-dependencies.md) |
| `decisions/` 設計判断 | [React＋Vite の SPA](decisions/0001-react-vite-spa.md) · [アカウント削除の JWT 検証](decisions/0002-delete-account-jwt.md) · [機能別の配置とアプリでの合成](decisions/0003-feature-architecture.md) |
| `process/` 開発と運用 | [開発・テスト・デプロイ](process/development.md) · [マイグレーション](process/database-migrations.md) · [認証・アカウント設定](process/account-security.md) · [GitHub の管理](process/github-administration.md) · [ドキュメントの更新方法](process/documentation.md) |
| `internal/` 進捗管理 | [コードレビュー対応 Todo](internal/review-todo.md) |
| `log/` 記録 | [2026-12-01 コードレビュー](log/2026-12-01-code-review.md) · [2026-12-08 レビュー対応まとめ](log/2026-12-08-code-review-response.md) · [2026-12-08 プロジェクトレビュー](log/2026-12-08-project-review.md) |

機能や設定を変更するときは、実装と同じ PR で関連する資料も更新します。[ドキュメントの運用](process/documentation.md)

[TypeScript 移行・カバレッジの検証記録](log/2026-12-26-refactoring.md) · [Chromium を含むカバレッジの検証記録](log/2026-12-27-coverage.md) · [追加テスト](log/2026-12-27-coverage-followup.md) · [境界値・権限](log/2026-12-27-coverage-boundaries.md) · [非同期処理の検証](log/2026-12-27-coverage-async.md) · [4指標100%の検証記録](log/2026-12-28-coverage.md) · [下書き・認証・機能の取り外し検証](log/2026-12-28-review-followup.md)

## 技術リファレンス

- [フロントエンドのビルドと配信](reference/frontend-build.md)
- [マイグレーションと PostgreSQL](reference/postgresql-and-migrations.md)
- [Supabase Auth と Edge Functions](reference/supabase-auth.md)
- [CI とブラウザーテスト](reference/ci-and-browser-tests.md)
- [GitHub Checks の日本語案内](reference/github-ci-feedback.md)
- [GitHub の共同開発機能](reference/github-collaboration.md)
