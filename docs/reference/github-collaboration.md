# GitHub の共同開発機能

琉CHARGE で使う機能と用語を説明します。[参加者向け開発ガイド](../../CONTRIBUTING.md) · [管理者向けの設定手順](../process/github-administration.md)

## GitHub Flow と Issue・PR の関係

作業ブランチにコミットして PR を作成すると、`main` へ反映する前に差分と確認結果を共有できます。Draft PR で作業途中の変更を共有し、Ready for review に切り替えてレビューを依頼します。Issue に背景と完了条件を書き、PR にその実装と検証を記録します。PR をデフォルトブランチへマージすると、説明に `Closes #35` がある場合に Issue #35 が閉じます。最終対応になるまで Issue を開いたまま扱う場合は `Refs #35` と記載します。[GitHub Flow](https://docs.github.com/en/get-started/using-github/github-flow) · [PR と Issue のリンク](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)

## コミットメッセージ

Conventional Commits は `type(scope): 説明` の形で変更の目的を表します。scope は任意です。琉CHARGE では `fix(auth): 認証コードの期限切れを案内する` のように英語の type と scope、日本語の説明を使います。`auth`、`map`、`review`、`database`、`deps` などを変更内容に合わせて指定します。[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)

| type | 用途 |
| --- | --- |
| `feat` | 機能追加 |
| `fix` | 不具合修正 |
| `refactor` | 挙動を保つコード整理 |
| `docs` | ドキュメント |
| `style` | コード整形 |
| `perf` | 性能改善 |
| `test` | テスト |
| `build` | ビルド設定・依存関係 |
| `ci` | CI |
| `chore` | その他の保守 |
| `revert` | 変更の取り消し |

## マージ方式と Ruleset

Squash and merge は PR 内の変更をまとめて `main` に1コミットで追加します。PR タイトルがコミットの件名、PR 本文が説明の初期値になります。Merge commit は作業コミットと分岐を保存し、Rebase and merge は作業コミットを順番に積み直します。琉CHARGE で有効な方式は Squash and merge です。[GitHub のマージ方式](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/about-merge-methods-on-github)

Ruleset は対象ブランチに、PR、承認者数、会話の解決などの条件を設定します。Required status checks は PR のコミットに紐づくチェックが成功したことを確認します。初回は GitHub Actions でジョブを実行し、チェック名と発行元を確認してから条件に追加します。[リポジトリの Ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)

## Projects とラベル

Projects は Issue・PR をカードや表で表示し、`Status` や担当者で整理します。タスクの区分は Issue ラベル、現在の作業状態は Projects の `Status` で表します。例として、建物マーカーの不具合は `bug` と `priority: high` を付け、作業中は `In Progress` に置きます。[GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects)

| ラベル | 用途 |
| --- | --- |
| `enhancement` | 機能追加・改善 |
| `bug` | 不具合 |
| `documentation` | ドキュメント |
| `security` | 公開できるセキュリティ改善 |
| `refactor` | 内部構造の改善 |
| `discussion` | 仕様や方針の検討 |
| `priority: high` / `priority: low` | 優先度 |
