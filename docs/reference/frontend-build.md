# フロントエンドのビルドと配信

## SPA と遅延読み込み

Vite は `index.html` を入口に JavaScript、CSS、画像などをビルドします。琉CHARGE では出力先の `dist/` を Vercel で配信します。地図や画面遷移などはブラウザーで実行し、認証やデータの永続化は Supabase を利用します。[静的配信の仕様](https://vite.dev/guide/static-deploy) · [構成の採用理由](../decisions/0001-react-vite-spa.md)

`lazy(() => import(...))` は、React が対象のコンポーネントを初めて描画しようとしたときにモジュールを取得します。`Suspense` の `fallback` は読み込み中に表示します。初回の読み込みを遅らせたいダイアログは、開くまでは描画対象に含めず、閉じるアニメーションやフォーカス復帰に必要な状態を維持します。[React の lazy](https://react.dev/reference/react/lazy) · [琉CHARGE の初回読み込み](../system/architecture.md#初回読み込み)

Vite 8 では `build.rolldownOptions.output.codeSplitting.groups` に、分割したいモジュールの条件と出力名を指定できます。琉CHARGE は React、Leaflet、Supabase をそれぞれに設定しています。依存ファイルの名前が同じビルド間では、ブラウザーが既存のキャッシュを再利用できます。[Rolldown の分割設定](https://rolldown.rs/reference/OutputOptions.codeSplitting) · [リポジトリの設定](../../vite.config.ts)

## スマートフォンのホーム画面

[サイトの入口](../../index.html) から [Web App Manifest](../../public/manifest.webmanifest) を参照します。名前は「琉CHARGE」、起動先とアプリの識別子は `/` です。教室や通知の URL から追加しても、マニフェストに対応した端末では特定の教室や申請を固定せず地図のトップから起動します。通常の共有リンクでは従来どおり URL の選択を読み取ります。

- 対応端末でホーム画面からアプリとして開くと、`display: standalone` でブラウザーのアドレスバーを省いた表示になります。地図や教室の取得にはネットワーク接続が必要です。
- [既存の稲妻](../../public/favicon.svg) を白背景で PNG に書き出しています。iOS は [180×180 の Apple Touch Icon](../../public/apple-touch-icon.png)、Android は [192×192](../../public/icons/icon-192.png) と [512×512](../../public/icons/icon-512.png) を使います。端末の形に合わせて切り抜く [maskable 版](../../public/icons/icon-maskable-512.png) は、稲妻が中央の半径40%の円に収まるよう外周に余白を設けています。
- アイコン変更時は PNG 4枚も更新します。`node --test tests/browser/bundleLoading.test.mts` でビルド後の起動先と画像サイズを確認できます。実端末ではホーム画面に追加してから、名前・アイコンの見切れ・起動時の表示を確認します。

[WebKit のホーム画面表示とアイコン](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Apple のアイコン指定](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) · [Web App Manifest](https://web.dev/articles/add-manifest) · [切り抜き時の安全領域](https://web.dev/articles/maskable-icon)

## 初回バンドルの計測

`npm run build -- --manifest` で `dist/.vite/manifest.json` が出力されます。manifest の `file` は出力ファイルのパス、`imports` は静的依存のキー、`dynamicImports` は動的依存のキーです。初回画面を表示する JavaScript の合計は、`index.html` と起動設定の検証直後に読み込む `src/App.tsx` からそれぞれ `imports` をたどり、同じファイルを一度ずつ数えます。gzip サイズはファイル単位で圧縮して合計します。[Vite の manifest 形式](https://vite.dev/guide/backend-integration) · [レビュー前後の実測値](../log/2026-12-08-code-review-response.md#6-最初に読み込む-javascript-を減らした)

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
if (manifest['src/App.tsx']) collect('src/App.tsx')
const sizes = [...files].map(file => gzipSync(readFileSync(`dist/${file}`)).length)
console.log(`初回 JavaScript ${sizes.length} ファイル、gzip ${(sizes.reduce((total, size) => total + size, 0) / 1000).toFixed(1)} kB`)
JS
```

## 再デプロイとキャッシュ

デプロイ前から開いているタブは、後から分割ファイルが必要になったときに、旧ビルドの URL を参照することがあります。そのファイルが配信先にない場合、動的 import が失敗し、Vite が `vite:preloadError` を通知します。`event.payload` に元のエラーが入ります。琉CHARGE は同じタブ・同じビルドにつき一度だけオンライン時に自動再読み込みし、取得に再度失敗した画面には手動で再読み込みするボタンを表示します。[Vite の読み込みエラー](https://vite.dev/guide/build#load-error-handling) · [復帰処理](../../src/main.tsx)

`Cache-Control: no-cache` を受け取ったブラウザーは、HTML をキャッシュから再利用する前にサーバーへ再検証します。Vercel の `vercel.json` では `headers` に対象パス（`source`）と返すヘッダーを指定します。琉CHARGE の対象は `/` と `/index.html` です。配信後は `curl -I 'https://ryu-charge.vercel.app/'` と `curl -I 'https://ryu-charge.vercel.app/index.html'` で実際のレスポンスを確認できます。[HTTP キャッシュ仕様](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.4) · [Vercel の headers](https://vercel.com/docs/project-configuration/vercel-json#headers) · [配信設定](../../vercel.json)

## 起動時のエラーと削除確認

起動時は `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` を検査します。接続に必要な値が不足しているときは画面に変数名を表示します。変数の設定を修正した後は、開発サーバーを再起動するか配信先で再ビルドします。

アプリの描画に失敗した場合は Error Boundary が案内を表示します。「もう一度表示」で画面を開き直せます。古いタブで分割ファイルを取得できない場合などは「ページを再読み込み」を使います。[React の Error Boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)

投稿の削除確認やデモへのログイン案内は Base UI のダイアログを使います。削除確認では「キャンセル」にフォーカスが入り、Esc またはキャンセルで閉じます。削除要求を送るのは「削除する」を選んだ場合です。処理の失敗や写真の回収待ちは、対象の投稿一覧に表示します。

## ルートと機能の境界

React の指針は、UI を責務に応じて分け、状態を必要な共通の親に置くこと。App のファイル名や行数の規則はない。琉CHARGE は単一の SPA なので main で一度だけ createRoot し、StrictMode と起動時のエラー処理を設定する。App は Provider と画面を組み合わせる。URL のクエリと履歴で選択を表現できるためルーターは追加しない。[Thinking in React](https://react.dev/learn/thinking-in-react) · [createRoot](https://react.dev/reference/react-dom/client/createRoot)

Bulletproof React から機能別の配置と上位での合成を、Feature-Sliced Design から必要なものだけを公開する境界を採用した。機能間の依存は一覧・投稿などで一方向の参照を許可している。すべてのモジュールを一括再公開すると、遅延読み込みする画面まで初期ロードに含めるおそれがあるため、個別の公開モジュールと小さな index を使い分ける。[Bulletproof React の構成例](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) · [Feature-Sliced Design の Public API](https://feature-sliced.design/docs/reference/public-api)

## TypeScript の型管理

- `strict` と `noImplicitAny` を有効、`allowJs` を無効にする。ブラウザーと Node.js のコードは tsconfig.json、画像 Worker は tsconfig.worker.json、Deno の関数は tsconfig.edge.json で検査する。SDK 更新時は npm: 指定、paths、ロックファイルを合わせる。ローカルの型チェックだけでは Deno 実行環境の互換性まで保証できない。
- [生成型](../../src/shared/lib/database.types.ts) は直接編集しない。取得・登録・更新に Tables、TablesInsert、TablesUpdate を使い、トリガーや RPC の差は [ClientDatabase](../../src/shared/lib/clientDatabase.ts) に限定する。表示する列だけを Pick し、評価集計や利用可否は機能側で付加する。Props は操作や表示に必要な型に絞る。
- URL、端末保存、画像、JSON など外部入力は実行時にも検証する。型だけで権限を決めず、RLS の拒否や更新件数ゼロをテストする。
- [Vite の環境変数](../../src/vite-env.d.ts)は `strictImportMetaEnv` と変数名・必須性の宣言を併用する。値の有無や URL の確認は起動時に行う。SDK の利用者メタデータと関数の応答は必要な項目を絞り込んでから使用する。[削除 API の応答条件](../contracts/data-access.md#アカウント削除-api)
- 画像変換の [Worker と呼び出し元のメッセージ型](../../src/data/images/workerMessages.ts) を共通にする。成功時に HEIC は ImageBitmap、WebP は ArrayBuffer を返す。変換失敗は `error: true` で識別する。
