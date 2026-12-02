# 琉CHARGE の共同開発ガイド

変更は **Issue → 作業ブランチ → Pull Request → レビュー → マージ** の順で進めます。Issue に目的と完了条件を、Pull Request（PR）に実装の理由と確認結果を残します。

## 参加するとき

1. GitHub で琉CHARGE の Issues を開き、対応する Issue の担当者と完了条件を確認します。新しい作業は Issue テンプレートから登録します。仕様がまだ決まっていない場合は「仕様・方針の相談」を選びます。
2. 手元で開発環境を準備します。[ローカル起動とテスト](docs/process/development.md)
3. 作業を引き受けたら Issue の担当者を設定し、ボードの編集権限がある場合は該当項目を `In Progress` に移します。[琉CHARGE 開発ボード](https://github.com/users/tamasyun/projects/1/views/1)

## ブランチとコミット

`main` を本番用の基準にします。作業ごとに最新の `main` から `種類/Issue番号-変更内容` のブランチを作ります。名前の変更内容は短い英語にします。

| 例 | 用途 |
| --- | --- |
| `feat/35-building-search` | 機能追加 |
| `fix/36-map-marker` | 不具合修正 |
| `refactor/37-auth` | 動作を保った内部改善 |
| `docs/38-readme` | 資料の更新 |
| `chore/39-dependencies` | 開発環境や依存関係の整備 |
| `hotfix/40-login-error` | 緊急の不具合修正 |

以下は Issue #35 の例です。作業ツリーを確認してから切り替えます。

```sh
git status --short
git switch main
git pull --ff-only origin main
git switch -c feat/35-building-search
```

コミットは一つの目的にまとめ、`type(scope): 変更の説明` を使います。scope は任意で、説明は日本語です。PR のタイトルも、マージ後のコミットとして読めるよう同じ形式にします。[タイプ一覧と書き方](docs/reference/github-collaboration.md#コミットメッセージ)

```sh
git add 対象ファイル
git commit -m "feat(map): 建物名で検索できるようにする"
git push -u origin feat/35-building-search
```

## PR を作成してレビューを依頼する

1. `main` を宛先に PR を開きます。途中共有には Draft を使い、確認できる状態になったらレビューを依頼して Issue を `In Review` に移します。
2. テンプレートに関連 Issue、変更内容、実装理由、影響範囲、確認結果、残課題を書きます。Issue の完了条件をすべて満たす PR には `Closes #35`、一部を対応する PR には `Refs #35` を書きます。
3. 実行したコマンドと結果を記録します。UI を変えたら PC とスマートフォンでの結果を、データや認証を変えたら検証環境での許可・拒否の結果を記録します。環境の違いや未検証事項も記載します。
4. 別のメンバーが差分とテスト結果を見て承認し、指摘を解消します。レビュー後に実質的な差分が入った場合は、追加分の確認を依頼します。CI が使えるようになったら、`verify` が成功していることを確認します。
5. **Squash and merge** で取り込み、Issue を `Done` にします。本番配信や DB 適用が必要な場合は、PR にその作業と確認結果を追記します。

DB や認証の変更は、本番への適用はアプリの配信と別に管理します。マイグレーション、RLS、Auth Hook、Edge Function の変更がある場合は、適用順序とアプリへの影響を PR に記載します。[DB の変更と履歴](docs/process/database-migrations.md) · [認証の設定](docs/process/account-security.md)

## GitHub Projects の進捗

| 状態 | 移すタイミング |
| --- | --- |
| Backlog | 対応候補を登録した |
| Ready | 要件と完了条件が揃った |
| In Progress | 担当者が作業を始めた |
| In Review | PR がレビュー可能になった |
| Done | マージされ、Issue の完了条件を満たした |

Issue に背景・要件・完了条件、Projects に担当と現在の状態を置きます。外部レビュー全体の進捗はリポジトリの Todo から確認できます。[GitHub 側の運用設定](docs/process/github-administration.md) · [レビュー対応 Todo](docs/internal/review-todo.md)

## AI を使うとき

生成したコードや資料は、変更を提出する人が確認します。テスト結果を確かめ、実装理由を説明できる状態にしてからレビューを依頼してください。AI によるコミット・PR 作成は、担当者が依頼したブランチ内で行えます。マージは人が行います。鍵、パスワード、実ユーザーのデータは AI への入力、Issue、PR、ログに含めません。[エージェント向けルール](AGENTS.md) · [脆弱性の報告](SECURITY.md)
