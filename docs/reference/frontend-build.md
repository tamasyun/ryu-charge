# フロントエンドのビルドと配信

## SPA と遅延読み込み

Vite は `index.html` を入口に JavaScript、CSS、画像などをビルドします。琉CHARGE では出力先の `dist/` を Vercel で配信します。地図や画面遷移などはブラウザーで実行し、認証やデータの永続化は Supabase を利用します。[静的配信の仕様](https://vite.dev/guide/static-deploy) · [構成の採用理由](../decisions/0001-react-vite-spa.md)

`lazy(() => import(...))` は、React が対象のコンポーネントを初めて描画しようとしたときにモジュールを取得します。`Suspense` の `fallback` は読み込み中に表示します。初回の読み込みを遅らせたいダイアログは、開くまでは描画対象に含めず、閉じるアニメーションやフォーカス復帰に必要な状態を維持します。[React の lazy](https://react.dev/reference/react/lazy) · [琉CHARGE の初回読み込み](../system/architecture.md#初回読み込み)

Vite 8 では `build.rolldownOptions.output.codeSplitting.groups` に、分割したいモジュールの条件と出力名を指定できます。琉CHARGE は React、Leaflet、Supabase をそれぞれに設定しています。依存ファイルの名前が同じビルド間では、ブラウザーが既存のキャッシュを再利用できます。[Rolldown の分割設定](https://rolldown.rs/reference/OutputOptions.codeSplitting) · [リポジトリの設定](../../vite.config.js)

## 初回バンドルの計測

`npm run build -- --manifest` で `dist/.vite/manifest.json` が出力されます。manifest の `file` は出力ファイルのパス、`imports` は静的依存のキー、`dynamicImports` は動的依存のキーです。初回画面を表示する JavaScript の合計は、`index.html` と起動設定の検証直後に読み込む `src/App.jsx` からそれぞれ `imports` をたどり、同じファイルを一度ずつ数えます。gzip サイズはファイル単位で圧縮して合計します。[Vite の manifest 形式](https://vite.dev/guide/backend-integration) · [レビュー前後の実測値](../log/2026-12-08-code-review-response.md#6-最初に読み込む-javascript-を減らした)

```sh
npm run build -- --manifest
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'))
const visited = new Set()
const files = new Set()

function collect(id) {
  if (visited.has(id)) return
  visited.add(id)
  const chunk = manifest[id]
  if (chunk.file.endsWith('.js')) files.add(chunk.file)
  for (const dependency of chunk.imports ?? []) collect(dependency)
}

collect('index.html')
if (manifest['src/App.jsx']) collect('src/App.jsx')
const sizes = [...files].map(file => gzipSync(readFileSync(`dist/${file}`)).length)
console.log(`初回 JavaScript ${sizes.length} ファイル、gzip ${(sizes.reduce((total, size) => total + size, 0) / 1000).toFixed(1)} kB`)
JS
```

## 再デプロイとキャッシュ

デプロイ前から開いているタブは、後から分割ファイルが必要になったときに、旧ビルドの URL を参照することがあります。そのファイルが配信先にない場合、動的 import が失敗し、Vite が `vite:preloadError` を通知します。`event.payload` に元のエラーが入ります。琉CHARGE は同じタブ・同じビルドにつき一度だけオンライン時に自動再読み込みし、取得に再度失敗した画面には手動で再読み込みするボタンを表示します。[Vite の読み込みエラー](https://vite.dev/guide/build#load-error-handling) · [復帰処理](../../src/main.jsx)

`Cache-Control: no-cache` を受け取ったブラウザーは、HTML をキャッシュから再利用する前にサーバーへ再検証します。Vercel の `vercel.json` では `headers` に対象パス（`source`）と返すヘッダーを指定します。琉CHARGE の対象は `/` と `/index.html` です。配信後は `curl -I 'https://ryu-charge.vercel.app/'` と `curl -I 'https://ryu-charge.vercel.app/index.html'` で実際のレスポンスを確認できます。[HTTP キャッシュ仕様](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.4) · [Vercel の headers](https://vercel.com/docs/project-configuration/vercel-json#headers) · [配信設定](../../vercel.json)

## 起動時のエラーと削除確認

起動時は `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` を検査します。接続に必要な値が不足しているときは画面に変数名を表示します。変数の設定を修正した後は、開発サーバーを再起動するか配信先で再ビルドします。

アプリの描画に失敗した場合は Error Boundary が案内を表示します。「もう一度表示」で画面を開き直せます。古いタブで分割ファイルを取得できない場合などは「ページを再読み込み」を使います。[React の Error Boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)

投稿の削除確認やデモへのログイン案内は Base UI のダイアログを使います。削除確認では「キャンセル」にフォーカスが入り、Esc またはキャンセルで閉じます。削除要求を送るのは「削除する」を選んだ場合です。処理の失敗や写真の回収待ちは、対象の投稿一覧に表示します。
