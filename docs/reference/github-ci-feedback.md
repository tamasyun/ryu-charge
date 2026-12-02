# GitHub Checks の日本語案内

PR の Checks には、ビルドなどを実行する `verify` と、運用ルールを確認する「PR の命名・記載」が表示されます。失敗したチェックの詳細を開き、日本語の注釈で確認箇所を絞ってから、その前の技術ログを読みます。

| 日本語の案内 | 修正・確認する箇所 |
| --- | --- |
| ブランチ名の形式 | `ci/21-japanese-feedback` のように種類、Issue 番号、短い変更内容を付けます。 |
| コミットメッセージ・PR タイトルの形式 | `fix(auth): ログイン処理を修正` のように、変更の種類と説明を記入します。scope は任意です。文脈上必要なら影響を明示する `!` も使えます。 |
| 関連 Issue・PR 本文の記入漏れ | `Refs #21` などの関連 Issue を書き、テンプレートに沿って変更理由、影響範囲、動作確認、残っている確認を書きます。該当項目がなければ「該当なし」と記入できます。Draft では本文を書き進め、Ready for review にしたときに記載を確認します。 |
| Lint・テスト・ビルドに失敗 | 注釈の前に表示されたファイル、テスト名やエラーを確認し、同じコマンドをローカルで実行します。 |

PR の命名・記載チェックでは、比較先のブランチに含まれていない作業コミットの件名を確認します。マージコミットは対象外です。日本語の注釈には PR の本文やコミットの原文を出力しません。日本語注釈は Actions の `::error::` で追加し、npm、ESLint、Playwright、Vite が出力した技術ログはそのまま表示します。[GitHub Actions の注釈仕様](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-error-message)

## PR 本文の記載例

```md
Refs #21

## 変更内容と理由

テストに失敗したときに、確認箇所を日本語で案内します。

## 影響範囲と反映手順

GitHub Actions の表示が変わります。

## 動作確認

Lint の失敗を再現し、日本語の注釈と元のログが表示されることを確認しました。

## 残っている確認・懸念事項

該当なし。
```

CI は Chromium・WebKit と依存ライブラリが入った Playwright の公式コンテナで実行します。コンテナ自体の初期化に失敗した場合は、GitHub が表示する `Initialize containers` ステップのログを確認します。

チェックの処理と出力文は、それぞれ [PR の運用チェック](../../.github/workflows/pr-conventions.yml) と [ビルド・テストの CI](../../.github/workflows/ci.yml) から確認できます。
