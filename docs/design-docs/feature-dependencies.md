# 機能別の依存関係

[システム構成](../system/architecture.md) · [設計資料](../reference/frontend-build.md#ルートと機能の境界) · [検証記録](../log/2026-12-26-refactoring.md)

## 境界の決め方

建物を選ぶと教室・コンセントを同じ取得結果から表示し、編集後に同じキャッシュを更新する。このため三者を `campus` にまとめた。一方、地図は建物データと操作用のコールバックを受け取れば描画できる。アプリで地図を生成して `CampusLayout` に渡すことで、一覧側に Leaflet の知識が入らない。

| 機能 | 所有する処理 | 直接参照する他の機能 |
| --- | --- | --- |
| account | ログイン・登録、プロフィール、パスキー、アカウント削除、設定ダイアログ | auth、requests、room-access |
| auth | 認証コンテキスト、大学メール判定、セッション保存 | なし |
| campus | 検索、URL と選択、建物一覧、教室詳細と設備の投稿・編集 | auth、photos、requests、room-access |
| map | 地図、マーカー配置、端末の現在地 | なし |
| photos | 写真の表示・アップロード・削除、回収記録 | auth |
| requests | 変更申請、管理者の処理、通知からの遷移 | photos |
| reviews | 評価集計、投稿・編集・削除、いいねと並べ替え | auth、photos |
| room-access | 利用時間、利用可否、所属一覧 | なし |

表はアプリ本体の静的・動的 import、型と CSS を含む直接参照を示す。別に `data/supabase.ts` が auth の保存処理を利用する。表が「なし」でもデータ取得を通じて認証基盤が必要な場合がある。DB 型と UI の共通処理を置く shared からは shared 内だけを参照する。

```mermaid
flowchart TD
  main --> AppStartup --> App
  App --> AppProviders --> AuthProvider
  App --> CampusScreen
  CampusScreen --> map
  CampusScreen --> campus
  CampusScreen --> account
  CampusScreen --> reviews
  CampusScreen --> photos
  CampusScreen --> requests
  campus --> photos & requests & auth & room-access
  account --> requests & auth & room-access
  reviews --> photos & auth
  requests --> photos
  photos --> auth
```

## 公開するモジュール

各機能の `index.ts` が標準の入口。機能内では実装を直接参照する。ほかの機能や app、data から機能内部のファイルを直接指定しない。

- [reviews/index.ts](../../src/features/reviews/index.ts) は一覧用の集計表示とフックを公開し、レビュー一覧とフォームは遅延読み込みする。[CampusScreen](../../src/app/CampusScreen.tsx) が集計表示を `roomInfo`、詳細を `roomContent`、投稿画面を `editor` に渡す。campus は各領域を配置し、評価の計算や投稿可否の判定を持たない。
- photos、requests、room-access の `ui.ts` は必要な画面を個別に読み込む入口。[requests/public.ts](../../src/features/requests/public.ts) は管理者判定と教室の依存確認を画面から独立して公開する。すべての実装を一括で再公開しない。

## 機能を追加する

1. `src/features/<機能名>/` に実装と CSS、必要に応じて `tests/` に単体・UI テストを置く。機能をまたぐテストは接続を担当する app、data またはルートの `tests/` に置く。
2. 使う側に必要な操作・型を `index.ts` で明示する。画面の読み込みを分ける場合は既存の遅延読み込み方法を使い、ビルド出力とブラウザーで読み込み時期を検証する。
3. app で画面を組み合わせる。依存が逆向きになる場合は props でデータや操作を渡す。ユーザー別の取得は既存の QueryClient とキーの区分を使い、更新後に対象のキャッシュを無効化する。
4. 表と図を更新し、`npm run lint` と `npm run typecheck` を実行する。[依存検査](../../scripts/check-architecture.mts) では shared の外向き参照、機能から app への逆参照、公開入口以外の参照、ファイルと機能の循環を禁止する。相対パス、tsconfig の `/src/*`、クエリ付き import、文字列の動的 import・CSS の @import・Worker の new URL も検査する。実行時に組み立てるパスとテストは依存グラフの対象外。テストの参照は型検査で確認する。

## 機能を外す

未コミット変更を含む使い捨ての作業コピーで、対象のディレクトリを src の外へ退避し、公開入口を使っていた箇所を調整する。実際に確認した例を示す。

| 機能 | アプリ側で外す接続 |
| --- | --- |
| map | `app/CampusScreen.tsx` で CampusMap の import・地図用の派生値・描画を外し、CampusLayout に `map={null}` を渡す |
| reviews | `app/CampusScreen.tsx` で集計・一覧・フォーム・戻る操作の接続を外す。`app/useCampusPosting.ts` からレビューの投稿再開と編集の制御を外す |

取り外した機能を直接 import する結合テストは作業コピーで分ける。残った構成で `node scripts/check-architecture.mts`、`npm run typecheck`、`npm run build`、`npx vitest run src/features src/shared src/data` を行う。[検証範囲と結果](../log/2026-12-28-review-followup.md)

実際に機能を廃止する場合は、関連する結合テストやブラウザーテスト、仕様、デモでの既存データの扱いも更新する。DB のテーブルやポリシーは別途移行を判断する。
