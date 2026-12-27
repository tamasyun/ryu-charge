# 非同期処理・権限・ブラウザー操作の追加検証

[前回の境界値・権限テスト](2026-12-27-coverage-boundaries.md)と同じ128ファイルを測定した。Vitest は420件から514件へ増加した。実装変更で文や分岐の総数も変わったため、実行数と総数を併記する。[計測方法](../reference/ci-and-browser-tests.md#カバレッジ)と[移行時の構成・設計](2026-12-26-refactoring.md)も参照。

| 指標 | 前回 | 今回 | 未実行 |
| --- | ---: | ---: | ---: |
| 文 | 98.37% (4051/4118) | 99.44% (4114/4137) | 23 |
| 分岐 | 93.48% (3330/3562) | 98.17% (3492/3557) | 65 |
| 関数 | 100% (994/994) | 100% (995/995) | 0 |
| 行 | 99.96% (3329/3330) | 99.97% (3341/3342) | 1 |

## 検証した挙動と修正

- ログイン・登録の二重送信、OTP 再送、認証のキャンセル、パスキーの名前変更、ログアウト時の状態遷移を検証した。アカウント削除ではレビュー一覧や削除準備 RPC の結果が配列でない場合、空の一覧と区別して 503 を返す。ファイルと Auth ユーザーの削除へ進まず、取得済みのロックは解放する。
- 写真取得の途中でアカウントを変更した場合、前のリクエストの失敗が新しい表示に残らないようにした。写真登録では返却された ID の重複、件数や保存先の不一致、失敗時の後始末を検証した。画像変換で null などが投げられても元の原因を維持する。
- レビュー編集中の遅延応答、いいねの追加と解除、権限拒否、キャッシュの更新を検証した。写真の一括登録といいねのエラー処理を分け、成功・失敗を個別に確認した。再計測した LCOV に負の分岐回数はない。
- 教室の編集権限と期限、利用時間の終端、タブ復帰、位置情報の許可と解除、画面幅ごとのパネル操作、デモの更新と初期化、マイグレーション履歴の差異を検証した。

## 残りの検証方針

未達ファイルは71件から30件に減少した。行が実行済みでも同じ行の式やコールバックが未実行の場合がある。下表は文・分岐・関数・行のいずれかが未達のファイルを示す。行番号は今回の作業ツリーに対応する。

- LoginDialog は未実行の分岐が9件ある。ボタン無効化と送信中のガードが重なる条件を、再送タイマーや認証状態の切り替えと組み合わせて確認する。編集フォームやダイアログも、実際に発生する操作順と防御的な条件を切り分ける。
- 地図の初期化、パネルの高さ、画像サイズの代替値、Worker の SIMD 対応差はブラウザー環境とイベントのタイミングに依存する。対応端末や実際の失敗条件で再現を試す。
- CLI の直接起動条件は、別プロセスでの実行が計測に含まれるか確認する。ビルド時の環境変数や型で制限された入力についても、実際に到達できる条件を整理する。
- 唯一の未実行行は Supabase 自動生成型の Constants。現在は空の列挙定義で、アプリは型のみ参照する。値を読み込むだけのテストや計測除外は追加していない。

| ファイル | 未実行の文 / 分岐 / 関数 / 行 | 対象行 |
| --- | ---: | --- |
| [scripts/check-architecture.mts](../../scripts/check-architecture.mts) | 0 / 1 / 0 / 0 | 11 |
| [scripts/check-migration-history.mts](../../scripts/check-migration-history.mts) | 0 / 1 / 0 / 0 | 58 |
| [scripts/check-pr-conventions.mts](../../scripts/check-pr-conventions.mts) | 1 / 1 / 0 / 0 | 79 |
| [scripts/colors.mts](../../scripts/colors.mts) | 1 / 1 / 0 / 0 | 98 |
| [src/app/useCampusPosting.ts](../../src/app/useCampusPosting.ts) | 0 / 2 / 0 / 0 | 21, 76 |
| [src/data/demo/account.ts](../../src/data/demo/account.ts) | 0 / 2 / 0 / 0 | 102, 107 |
| [src/data/images/imageProcessor.ts](../../src/data/images/imageProcessor.ts) | 1 / 3 / 0 / 0 | 75, 204–205 |
| [src/data/images/readImageDataUrl.ts](../../src/data/images/readImageDataUrl.ts) | 1 / 1 / 0 / 0 | 6 |
| [src/data/images/webpEncoder.worker.ts](../../src/data/images/webpEncoder.worker.ts) | 0 / 1 / 0 / 0 | 8 |
| [src/features/account/AccountSettingsDialog.tsx](../../src/features/account/AccountSettingsDialog.tsx) | 2 / 2 / 0 / 0 | 164, 248 |
| [src/features/account/DeleteAccountForm.tsx](../../src/features/account/DeleteAccountForm.tsx) | 1 / 3 / 0 / 0 | 12, 50, 62 |
| [src/features/account/LoginDialog.tsx](../../src/features/account/LoginDialog.tsx) | 6 / 9 / 0 / 0 | 22, 191, 222, 242, 250, 265–266, 364, 447 |
| [src/features/account/account.ts](../../src/features/account/account.ts) | 0 / 1 / 0 / 0 | 115 |
| [src/features/account/useAccountDialogs.ts](../../src/features/account/useAccountDialogs.ts) | 0 / 2 / 0 / 0 | 38, 89 |
| [src/features/campus/BuildingDataForm.tsx](../../src/features/campus/BuildingDataForm.tsx) | 0 / 3 / 0 / 0 | 63, 92 |
| [src/features/campus/BuildingDetailsPanel.tsx](../../src/features/campus/BuildingDetailsPanel.tsx) | 1 / 4 / 0 / 0 | 80, 268, 279, 281 |
| [src/features/campus/BuildingRooms.tsx](../../src/features/campus/BuildingRooms.tsx) | 1 / 5 / 0 / 0 | 76, 94, 307 |
| [src/features/campus/useBuildingPosts.ts](../../src/features/campus/useBuildingPosts.ts) | 0 / 1 / 0 / 0 | 30 |
| [src/features/map/CampusMap.tsx](../../src/features/map/CampusMap.tsx) | 2 / 4 / 0 / 0 | 90, 116, 122, 140 |
| [src/features/photos/photoUpload.ts](../../src/features/photos/photoUpload.ts) | 1 / 1 / 0 / 0 | 86 |
| [src/features/photos/useRoomPhotos.ts](../../src/features/photos/useRoomPhotos.ts) | 0 / 2 / 0 / 0 | 50, 60 |
| [src/features/photos/utils/photoOrder.ts](../../src/features/photos/utils/photoOrder.ts) | 0 / 1 / 0 / 0 | 19 |
| [src/features/requests/Requests.tsx](../../src/features/requests/Requests.tsx) | 0 / 1 / 0 / 0 | 30 |
| [src/features/reviews/ReviewForm.tsx](../../src/features/reviews/ReviewForm.tsx) | 1 / 3 / 0 / 0 | 64, 75, 83 |
| [src/features/reviews/ReviewList.tsx](../../src/features/reviews/ReviewList.tsx) | 1 / 2 / 0 / 0 | 29, 39 |
| [src/features/reviews/RoomReviews.tsx](../../src/features/reviews/RoomReviews.tsx) | 0 / 1 / 0 / 0 | 58 |
| [src/features/room-access/WeeklyHours.tsx](../../src/features/room-access/WeeklyHours.tsx) | 2 / 4 / 0 / 0 | 104, 109, 123, 226 |
| [src/features/room-access/utils/weeklyHours.ts](../../src/features/room-access/utils/weeklyHours.ts) | 0 / 1 / 0 / 0 | 44 |
| [src/shared/components/PostDialogs.tsx](../../src/shared/components/PostDialogs.tsx) | 0 / 2 / 0 / 0 | 24, 44 |
| [src/shared/lib/database.types.ts](../../src/shared/lib/database.types.ts) | 1 / 0 / 0 / 1 | 635 |

## 検証範囲

- Node.js 25.1.0 で lint、循環依存・公開境界の検査、アプリ・Worker・Edge Functions の型検査、カバレッジ測定を実施した。単独のカバレッジ測定と npm test 内での再測定はファイルごとの集計まで一致した。
- ローカルの複製で src/features/map を取り外し、CampusScreen の地図接続だけを外した。依存検査、型検査、ビルドと features・shared の50ファイル335件が成功した。地図を使う画面全体の E2E は通常構成で検証する。
- TypeScript は228/228ファイル（ts 83、tsx 93、mts 52）。明示的な any、非 null アサーション、通常の型アサーションはいずれも0件。as const は35件で、今回増えた4件は CLI 入力、位置情報の権限、写真登録の失敗条件、画像寸法のテストでリテラル型を保つために使う。
- CI でも使用する下限を文・分岐・関数・行の順に 97/92/98/99% から 99/97/99/99% に引き上げた。GitHub Actions の Node.js 24 での結果は未確認。実際の OTP 配信、端末固有の認証、デプロイ済み Edge Functions は対象外。本番 DB、RLS、デプロイに変更はない。
- npm test は Vitest 514件、PGlite 10件、ブラウザー74件の計598件が成功した。写真5枚の一括登録テストでは、テスト用 DB 応答に実際の取得列である ID がなく、初回は Chromium と WebKit で失敗した。各行に異なる ID を付け、応答が逆順でも選択順に戻ることと ID の一意性を検証して再実行した。PC・スマートフォン相当の表示を含む。npm run build も成功した。
