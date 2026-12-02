import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const types = 'feat|fix|refactor|docs|style|perf|test|build|ci|chore|revert'
const branchFormat = new RegExp(`^(?:${types}|hotfix)/[1-9]\\d*-[a-z0-9]+(?:-[a-z0-9]+)*$`)
const subjectFormat = new RegExp(`^(?:${types})(?:\\([a-z0-9][a-z0-9./_-]*\\))?!?: [^\\s].*$`)
const requiredSections = ['変更内容と理由', '影響範囲と反映手順', '動作確認', '残っている確認・懸念事項']
const gitSha = /^[a-f0-9]{40}$/

export function checkPullRequest(pr, commitSubjects) {
  const errors = []
  if (!branchFormat.test(pr.head.ref)) {
    errors.push(['ブランチ名の形式', '種類/Issue番号-変更内容の形式で作業ブランチを作成してください。例 feat/35-building-search'])
  }
  if (!subjectFormat.test(pr.title)) {
    errors.push(['PR タイトルの形式', 'type(scope): 説明 の形式に修正してください。例 fix(auth): ログイン処理を修正'])
  }
  const invalidCommits = commitSubjects.filter(subject => !subjectFormat.test(subject)).length
  if (invalidCommits > 0) {
    errors.push(['コミットメッセージの形式', `${invalidCommits} 件のコミットの件名を確認してください。例 fix(auth): ログイン処理を修正`])
  }

  if (pr.draft) return errors

  const body = (pr.body ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '')
  if (!/\b(?:Closes|Refs)[ \t]+#[1-9]\d*\b/i.test(body)) {
    errors.push(['関連 Issue の記入漏れ', 'PR 本文に関連 Issue を記入してください。完了する場合は Closes #35、一部を対応する場合は Refs #35 と記入します。'])
  }
  const sections = new Map(body.split(/^##[ \t]+/m).slice(1).map(section => {
    const [heading, ...lines] = section.split(/\r?\n/)
    return [heading.trim(), lines.join('\n')]
  }))
  const missingSections = requiredSections.filter(heading => !/[\p{L}\p{N}]/u.test(sections.get(heading) ?? ''))
  if (missingSections.length) {
    errors.push(['PR 本文の記入漏れ', `テンプレートの次の項目に内容を記入してください。${missingSections.join('、')}`])
  }
  return errors
}

if (import.meta.main) {
  const pr = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request
  const { base, head } = pr
  if (!gitSha.test(base.sha) || !gitSha.test(head.sha)) {
    console.log('::error title=履歴を確認できません::PR の比較元と作業ブランチのコミットを確認してください。')
    process.exit(1)
  }

  const subjects = execFileSync('git', ['log', '--no-merges', '--format=%s', '-z', `${base.sha}..${head.sha}`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).split('\0').slice(0, -1)
  const errors = checkPullRequest(pr, subjects)
  for (const [title, message] of errors) {
    console.log(`::error title=${title}::${message}`)
  }
  if (errors.length) process.exitCode = 1
  else console.log('ブランチ名、コミット、PR の運用チェックに通過しました。')
}
