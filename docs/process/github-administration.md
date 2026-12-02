# GitHub の運用設定

共同開発を始める人は [参加者向け開発ガイド](../../CONTRIBUTING.md) を開いてください。この資料では、リポジトリ管理者が GitHub 側の設定と反映状況を確認します。

## main の保護

管理者の **Settings → Rules → Rulesets** にある `Protect main` は、`refs/heads/main` を対象とします。PR 経由、他のメンバー1名の承認、レビュー会話の解決を必須にし、直接 push、force push、削除を防ぎます。マージは Squash のみ有効で、統合後の作業ブランチは自動で削除されます。[Ruleset の仕様](../reference/github-collaboration.md#マージ方式と-ruleset)

管理者は GitHub CLI でも、対象ブランチに現在適用される条件を確認できます。

```sh
gh api repos/tamasyun/ryu-charge/rules/branches/main
gh repo view tamasyun/ryu-charge --json mergeCommitAllowed,rebaseMergeAllowed,squashMergeAllowed,deleteBranchOnMerge
```

## CI を必須にする

1. [CI ワークフロー](../../.github/workflows/ci.yml) を含む PR を開き、GitHub Actions で `verify` が成功することを確認します。このジョブが lint、テスト、ビルドを実行します。
2. Settings → Rules → Rulesets → Protect main で **Require status checks to pass** を開きます。実行履歴から `verify` を選び、発行元を GitHub Actions に設定します。
3. 設定を保存し、対象 PR の Checks とマージ欄でチェックが必須になったことを確かめます。チェックが失敗した場合は、Actions の失敗箇所を確認して PR のブランチで修正します。

本番マイグレーションの履歴監査は別のワークフローです。[開発と配信](development.md#ci-と配信)

## GitHub Projects

開発ボードの `Status` は **Backlog → Ready → In Progress → In Review → Done** の順です。既存 Issue #20 と #21 を取り込み、新規の対象 Issue もリポジトリから追加する設定です。プロジェクトの公開範囲は Private です。共同編集するメンバーのアクセスはボードの Settings → Manage access で管理します。[琉CHARGE 開発ボード](https://github.com/users/tamasyun/projects/1/views/1) · [運用と各ステータス](../../CONTRIBUTING.md#github-projects-の進捗)

## 導入状況

2026-12-02 に確認しました。

- [x] `main` の PR、承認、レビュー会話の解決、force push・削除の防止を Ruleset で有効化した。
- [x] Squash and merge、マージ後の作業ブランチ自動削除、非公開の脆弱性報告を有効化した。
- [x] Issue ラベル、参加者向けガイド、Issue・PR テンプレート、AI 向けのルールを整備した。
- [x] CI とチーム運用ファイルを作業ブランチで公開した。[CI の PR #23](https://github.com/tamasyun/ryu-charge/pull/23) · [資料とテンプレートの PR #26](https://github.com/tamasyun/ryu-charge/pull/26)
- [ ] `main` へ取り込み、Issue・PR の作成画面にテンプレートが表示されることを確認する。
- [ ] GitHub Actions の初回成功を確認し、`verify` を Ruleset の必須チェックに追加する。
- [x] GitHub Projects のボードを作成し、5つの列と Issue #20・#21 を確認した。
- [ ] 開発メンバーが Private のボードを閲覧・編集できるようにする。

日本語の案内と PR の運用チェックを [PR #27](https://github.com/tamasyun/ryu-charge/pull/27) に追加し、GitHub Actions 上で検証しました。取り込み後に [GitHub Checks の日本語案内](../reference/github-ci-feedback.md) を参照できます。CHANGELOG の自動生成は、チームで必要になった段階で導入します。
