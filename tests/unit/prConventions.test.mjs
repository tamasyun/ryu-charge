import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkPullRequest } from '../../scripts/check-pr-conventions.mjs'

const valid = {
  draft: false,
  head: { ref: 'ci/21-japanese-feedback' },
  title: 'ci(github): CI の案内を日本語にする',
  body: `Refs #21

## 変更内容と理由
ログを読む前に、失敗した工程が分かるようにします。

## 影響範囲と反映手順
CI の表示を変更します。

## 動作確認
日本語の案内が表示されることを確認しました。

## 残っている確認・懸念事項
該当なし。`,
}

const commit = 'ci: 日本語の案内を追加'

test('運用ルールに合うブランチ・タイトル・本文・コミットは通過する', () => {
  assert.deepEqual(checkPullRequest(valid, [commit, 'fix(api)!: 旧形式を廃止']), [])
})

test('ブランチ名・タイトル・コミットの不備を個別に案内する', () => {
  const invalid = { ...valid, head: { ref: 'feature/example' }, title: 'update' }
  const errors = checkPullRequest(invalid, [commit, 'update login', '::warning::untrusted'])
  assert.deepEqual(errors.map(([title]) => title), ['ブランチ名の形式', 'PR タイトルの形式', 'コミットメッセージの形式'])
  assert.match(errors[2][1], /2 件/)
  assert.doesNotMatch(JSON.stringify(errors), /untrusted|update login/)
})

test('Draft PR は本文を作成中でも、命名の違反は案内する', () => {
  assert.deepEqual(checkPullRequest({ ...valid, draft: true, body: null }, [commit]), [])
  assert.equal(checkPullRequest({ ...valid, draft: true, title: 'update', body: null }, [commit])[0][0], 'PR タイトルの形式')
})

test('テンプレートのコメントや空のチェックボックスを本文として数えない', () => {
  const body = `<!-- Closes #99 -->

## 変更内容と理由
<!-- 変更内容を記入 -->

## 動作確認
- [ ]`
  const errors = checkPullRequest({ ...valid, body }, [commit])
  assert.deepEqual(errors.map(([title]) => title), ['関連 Issue の記入漏れ', 'PR 本文の記入漏れ'])
  assert.match(errors[1][1], /変更内容と理由、影響範囲と反映手順、動作確認、残っている確認・懸念事項/)
})
