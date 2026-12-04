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

`Protect main` では GitHub Actions の `verify` を必須にし、マージ前に作業ブランチを最新の `main` に更新する設定を有効にしています。「PR の命名・記載」は [PR #27](https://github.com/tamasyun/ryu-charge/pull/27) で成功を確認し、必須チェックには登録していません。[Protect main の現在の設定](https://github.com/tamasyun/ryu-charge/rules/28548875)

`main` には CI ワークフローがまだありません。[PR #23](https://github.com/tamasyun/ryu-charge/pull/23) の `verify` は成功済みです。先に #23 をレビュー・マージし、その後で `verify` が未実行の [PR #24](https://github.com/tamasyun/ryu-charge/pull/24) などに最新の `main` を取り込むと、後続の PR でも必須チェックを実行できます。

設定を追加・見直すときは、次の順で確認します。

1. [CI ワークフロー](../../.github/workflows/ci.yml) を含む PR を開き、GitHub Actions で `verify` が成功することを確認します。このジョブが lint、テスト、ビルドを実行します。
2. Settings → Rules → Rulesets → Protect main で **Require status checks to pass** を開きます。実行履歴から `verify` を選び、発行元を GitHub Actions に設定します。
3. 設定を保存し、対象 PR の Checks とマージ欄でチェックが必須になったことを確かめます。チェックが失敗した場合は、Actions の失敗箇所を確認して PR のブランチで修正します。

本番マイグレーションの履歴監査は別のワークフローです。[開発と配信](development.md#ci-と配信)

## GitHub Projects

開発ボードは Public で、誰でも閲覧できます。ボードの編集・管理権限は所有者の `tamasyun` 1名に付与されています。共同編集するメンバーの権限は **Settings → Manage access** で管理します。

`Status` は **Backlog → Ready → In Progress → In Review → Done** の順です。Issue #20 と #21 は `In Progress` にあります。[琉CHARGE 開発ボード](https://github.com/users/tamasyun/projects/1/views/1) · [運用と各ステータス](../../CONTRIBUTING.md#github-projects-の進捗)

## 導入状況

2026-12-02 に確認しました。

- [x] `main` の PR、承認、レビュー会話の解決、force push・削除の防止を Ruleset で有効化した。
- [x] Squash and merge、マージ後の作業ブランチ自動削除、非公開の脆弱性報告を有効化した。
- [x] Issue ラベル、参加者向けガイド、Issue・PR テンプレート、AI 向けのルールを整備した。
- [x] CI とチーム運用ファイルを作業ブランチで公開した。[CI の PR #23](https://github.com/tamasyun/ryu-charge/pull/23) · [資料とテンプレートの PR #26](https://github.com/tamasyun/ryu-charge/pull/26)
- [ ] `main` へ取り込み、Issue・PR の作成画面にテンプレートが表示されることを確認する。
- [x] GitHub Actions の初回成功と、`verify` が Ruleset の必須チェックになっていることを確認した。[CI の実行結果](https://github.com/tamasyun/ryu-charge/actions/runs/46839557745)
- [x] 履歴監査用の `SUPABASE_ACCESS_TOKEN` と `SUPABASE_PROJECT_REF` を GitHub Actions に設定し、監査の初回実行を確認した。[初回実行](https://github.com/tamasyun/ryu-charge/actions/runs/46917981080)
- [x] 本番との履歴整理後に監査を再実行し、27件一致と履歴に記録した補正3件を確認した。[監査結果](https://github.com/tamasyun/ryu-charge/actions/runs/47260484142)
- [x] GitHub Projects のボードを作成し、5つの列と Issue #20・#21 を確認した。
- [x] ボードが Public であり、チームメンバーが閲覧できることを確認した。
- [ ] 共同編集するメンバーにボードの編集権限を付与する。

日本語の案内と PR の運用チェックを [PR #27](https://github.com/tamasyun/ryu-charge/pull/27) に追加し、GitHub Actions 上で検証しました。取り込み後に [GitHub Checks の日本語案内](../reference/github-ci-feedback.md) を参照できます。CHANGELOG の自動生成は、チームで必要になった段階で導入します。
