# 全面リファクタリングの追加レビューと最終検証

基準は `e529538`。作業中の差分を維持し、ローカルブランチ名を [レビューの Issue #21](https://github.com/tamasyun/ryu-charge/issues/21) に合わせて `refactor/feature-typescript` から `refactor/21-feature-typescript` に変更した。記録は Node.js 24.23.0 のローカル実行結果。

## 追加で修正した挙動

修正前に、削除結果の型違い、アカウント変更後の応答、投稿先を変更した後の応答に関する8件のテストと、画面幅・履歴移動に関する Chromium と WebKit のテストで問題を再現した。

- 画面を回転したときや PC で列数が変わったときも、入力欄と選択中の写真を保持する。作成中の投稿に加えて、既存の教室・設備・利用時間の編集にも破棄確認を適用する。利用時間を初期値に戻した場合は確認しない。[場所の選択と編集](../specs/campus-and-rooms.md#場所や設備を探す)
- 「戻る」「進む」を取り消すと元の URL と下書きが残り、破棄を確認すると目的の履歴に移る。WebKit で検索結果へ戻ったときにパネルが意図せず開く問題も見つかり、移動先の建物 ID を基にパネルを復元するよう修正した。[履歴処理](../../src/features/campus/useCampusSelection.ts) · [ブラウザーでの検証](../../tests/browser/demoBrowser.test.mts)
- 投稿開始時と現在のフォーム、セッションを比較する。前の投稿に対する成功応答や再取得の失敗が、新しいフォームを閉じたり、別の利用者にエラーを表示したりするのを防ぐ。[投稿フックのテスト](../../src/features/campus/tests/useBuildingPosts.test.tsx)
- 削除 API の応答を検証し、文字列の `"false"` などを成功と扱わない。ログアウト・削除の処理中に別の利用者へ切り替わった場合に古い応答を反映しない。写真の削除確認は HTTP 404 または定めた形式のエラーだけを不存在とみなす。[削除の契約](../contracts/data-access.md#アカウント削除-api) · [セッションのテスト](../../src/data/deletedSession.test.ts) · [写真削除のテスト](../../src/features/photos/tests/photoRemoval.test.mts)
- レビューの集計表示・デモの編集処理・専用 CSS・テストを reviews に集約し、campus から reviews への参照を解消した。機能の公開入口を限定し、ルート絶対パス・拡張子の違い・クエリ付き import も実ファイルに解決して検査する。[依存表と取り外し手順](../design-docs/feature-dependencies.md)

## PR 作成前の追加確認

- 最初のクリーンインストールで開発用の依存パッケージに監査指摘が8件あった。既存のバージョン範囲でロックファイルを更新し、`npm audit` の指摘が0件になった。本番用の依存は更新前も指摘0件だった。
- [鍵の読み取り](../../supabase/functions/_shared/defaultKey.ts)を共通化した。設定 JSON の構文、値、鍵の種類が不正な場合は設定値をエラーに含めず起動を止める。写真とマイグレーションの監査では JSON を `unknown` として受け取り、行の型や集計件数を確認してから結果を作る。修正前に6件の失敗を再現し、境界値を含む9件のテストを追加した。
- Deno 2.9.10 で `delete-account` と `request-mail` のエントリーポイントを型検査した。テスト設定とローカルホストに限定した HTTP サーバーで、許可したオリジンの事前確認（204）、拒否したオリジン（403）、認証なし（401）、通知の共有鍵なし（403）、メール配信設定なし（503）を確認した。実際の認証・配信先には接続していない。

## 構成と型

| 項目 | 移行前 | 現在 |
| --- | --- | --- |
| src の主な構成 | components、hooks、services、utils、auth、config、lib、demo | app、features（8機能）、data、shared |
| ルート | App.jsx 294行。選択、投稿、履歴、ダイアログ、画面合成 | [App.tsx](../../src/App.tsx) 11行。AppProviders と CampusScreen の合成 |
| 起動 | main.jsx 24行。マウントと分割ファイルの復帰 | [main.tsx](../../src/main.tsx) 26行。起動処理・StrictMode・マウント先の検査・createRoot |
| JS・TS 系ソース | TypeScript 5/157（3.18%） | TypeScript 251/251（100%）。ts 100、tsx 97、mts 54。残存 JS 0 |

[設計の理由と出典](../reference/frontend-build.md#ルートと機能の境界) · [各処理の担当](../system/architecture.md#認証と取得データの状態) · [型管理](../reference/frontend-build.md#typescript-の型管理)

Git 管理中と未追跡の追加予定ファイルを対象に、存在するソースを TypeScript の構文木で検査した。依存パッケージとビルド成果物は含まない。明示的な `any`、通常の型アサーション、非 null アサーション、`@ts-ignore`、`@ts-nocheck` は0件。SDK の任意メタデータと応答は必要な型に絞り、環境変数名と Worker の応答型も共有する。

`as const` は35件。実装と生成型で7件あり、ログインと設定タブの選択肢、編集モード、写真の取得列、画像形式、生成 DB 型の定数に使用する。テストの28件ではブラウザーと画面サイズの組み合わせ、エラーの種類、権限状態などのリテラル型を保つ。

## カバレッジ

| 指標 | 移行前 | 追加レビュー前 | 追加レビュー後 |
| --- | ---: | ---: | ---: |
| Statements | 49.21%（1861/3781） | 100%（4133/4133） | 100%（4311/4311） |
| Branches | 46.11%（1441/3125） | 100%（3504/3504） | 100%（3617/3617） |
| Functions | 48.79%（466/955） | 100%（998/998） | 100%（1040/1040） |
| Lines | 52.12%（1620/3108） | 100%（3348/3348） | 100%（3500/3500） |

[移行前](2026-12-26-refactoring.md)は統合計測がなかったため、既存テスト159件を Vitest に揃えて測定した。[前回](2026-12-28-coverage.md)の131ファイルから今回は146ファイルになった。実装の分割や変更により分母も変化している。計測設定や除外条件は前回と同じ。対象は src、scripts、supabase/functions の実装。テスト自身、設定、SQL、成果物を含めず、PGlite と E2E は別途実行する。[計測方法と CI の下限](../reference/ci-and-browser-tests.md#カバレッジ)

## 検証結果

- コミット対象のファイルを新しい作業コピーに展開し、`npm ci` から確認した。
- `npm run lint`、`npm run typecheck`、`npm run test:coverage`、`npm test`、`npm run build` がすべて成功。ファイルと機能の循環、公開入口の違反は検出されなかった。
- `npm test` で Vitest 81ファイル584件、PGlite 10件、Chromium・WebKit 76件の合計670件が成功した。単独のカバレッジ計測との重複分は数えていない。PC・スマートフォン相当の画面で、履歴、本文と写真の保持、地図、投稿、認証、遅延読み込みと復旧を確認した。
- 以下の2つの作業コピーで依存検査、型検査、ビルド、残った features・shared・data のテストが成功した。

| 退避した機能 | 変更したアプリ実装 | 残った範囲でのテスト |
| --- | --- | ---: |
| reviews | CampusScreen.tsx、useCampusPosting.ts | 52ファイル387件 |
| map | CampusScreen.tsx | 59ファイル421件 |

レビューを外した作業コピーだけで、直接参照する結合テスト5ファイル（RoomSummary、useCampusPosting、demoData、photoViewer、photoForms）を検査範囲の外に退避した。通常構成ではすべて実行した。取り外し検証は残った機能のビルドとテストを対象とした。機能を実際に廃止する際は、既存 URL の投稿先、DB 型や保存データ、仕様、関連 E2E の扱いを別途確認する。

## 未確認の範囲

この記録は PR 作成前の結果。GitHub Actions の結果は PR の Checks で確認する。実端末でのパスキーと画面回転、実メールへの OTP 配信、配信先の Edge Functions と本番での動作は未確認。カバレッジは測定対象を実行した割合であり、すべての入力や通信順序の正しさまでは保証しない。デプロイと本番 DB・RLS の変更は行っていない。
