# 追加テストとカバレッジの再検証

[前回の記録](2026-12-27-coverage.md)からテストを100件追加した。目標は4指標とも100%。計測対象は前回と同じ127ファイルで、除外・無視コメントの追加はない。PR イベントの入力検証の追加、配色出力の関数化、実行されたモジュールの V8 位置情報によって総数が変わった。

| 指標 | 当初 | 前回 | 今回 | 未実行 | CI 下限 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 文 | 49.21% | 86.37% | 96.38% (3973/4122) | 149 | 94% |
| 分岐 | 46.11% | 79.55% | 91.61% (3265/3564) | 299 | 89% |
| 関数 | 48.79% | 83.68% | 96.08% (958/997) | 39 | 94% |
| 行 | 52.12% | 89.45% | 98.52% (3281/3330) | 49 | 96% |

## 実行結果

ローカルで Node.js 25.1.0 を使用した。GitHub Actions の Node.js 24 での結果は未確認。PR 作成・デプロイ・本番 DB の変更は行っていない。

| 検証 | 結果 |
| --- | --- |
| npm run lint、npm run typecheck | 成功。循環依存なし。アプリ・テスト・Worker・Edge Functions の型を検査 |
| npm run test:coverage | Vitest 64ファイル375件成功。単体197件、jsdom 124件、Chromium 54件。各スイートの個別実行も成功 |
| npm test | 459件成功。上記375件に DB 等10件、Chromium・WebKit 74件を加えた。PC、スマートフォン幅、横向き、ブラウザー履歴も確認 |
| npm run build | 成功 |
| map の取り外し | 一時コピーから map を取り外し、CampusScreen の接続だけを変更。依存検査・型チェック・ビルド・残る features と shared の42ファイル243件が成功 |

TypeScript は214/214ファイル（ts 81、tsx 83、mts 50）。明示的な any、非 null アサーション、通常の型アサーションは0件。as const は前回の24件に、[起動条件](../../src/main.test.tsx#L25)、[削除時の応答](../../src/features/account/tests/AccountSettingsDialog.test.tsx#L273)、[認証時の応答](../../src/features/account/tests/LoginDialog.test.tsx#L410)、[監査コマンド](../../tests/unit/auditCommands.test.mts#L52)、[メール配信設定](../../tests/unit/edgeStartup.test.mts#L39)のリテラル型を保持する5件が加わった。

## 検証を追加した主な経路

- 起動時の設定不備、マウント先の欠落、オフライン・保存拒否・同一ビルドでの自動再読み込み抑止、遅延読み込みの失敗。
- 教室検索から戻る・進む、下書き破棄のキャンセルと確定、利用時間のドラッグ・重複コピー・本人限定の編集。教室名、階数、口数は上下限と範囲外を分けて検証した。
- アカウント設定での権限確認、所属の保存失敗、OTP 失敗、削除結果が不明な場合の再試行。申請の添付プレビューから競合後の再送、管理者の対応操作までを検証した。
- 写真の重複と DB 応答の欠損を区別し、既存ファイルを削除しないことと回収記録を確認。画像処理では実際の Worker に加え、転送データ、起動失敗、60秒のタイムアウトと復帰を確認した。
- Edge Functions の起動処理は HTTP 境界を制御し、テスト用の Deno.serve に登録したハンドラーを実行した。実際の Deno 環境と外部サービスは未検証。[測定環境と範囲](../reference/ci-and-browser-tests.md#カバレッジ)
- PR イベントは JSON を unknown として受け、SHA・ブランチ名・タイトル・本文などの型を確認してから Git に渡す。監査コマンドでは入力の競合、重複、不完全な履歴、読取専用の通信先、終了コードを検証した。

## 100%までに残る作業

未実行行があるのは22ファイル。別の58ファイルはすべての行を通っても分岐・文・関数のいずれかに未達がある。以下の順で、ユーザーに見える結果や副作用を定義して検証を追加する。

1. BuildingDetailsPanel の Drawer で、実際に下へスワイプしたときの閉じる操作とスナップ位置の変更を計測する。開閉ボタンの操作と同じ経路にはならない。地図はドラッグ開始とズーム中の選択変更を組み合わせる。
2. DeleteAccountForm の送信直前の CAPTCHA 期限切れや、認証状態の切り替わりと投稿再開が重なる場合を確認する。通常はボタンが無効なため、競合の発生条件を区別する。
3. 画像読み込みのタイムアウト、ブラウザーごとの Canvas と WebAssembly の対応差を検証する。WebP の SIMD 有無は実行環境に依存する。現在は別プロセスの WebKit テストを V8 に合算していない。
4. 生成 DB 型末尾の空の Constants、SPA で使わないサーバー描画用のコールバック、非 null が保証される場合のフォールバックなどは、実際の利用経路を確認する。実行数のためだけの import や、到達不能な状態を作るための型の偽装は行わない。
5. CLI の起動条件は Node で直接実行した結果と Vitest 内での実行を区別する。check-architecture の CLI 部分は lint で実行済み。別プロセスの計測結果を統合する場合はソース位置と重複の扱いを検証する。

## ファイル別の未達箇所

未達の80ファイル。行番号は LCOV の未実行行・分岐・関数開始位置をまとめたもの。文だけが未実行の箇所は coverage/index.html の強調表示も参照する。

| ファイル | 未実行数（文 / 分岐 / 関数 / 行） | 確認する行 |
| --- | --- | --- |
| [scripts/audit-photo-storage.mts](../../scripts/audit-photo-storage.mts) | 1 / 3 / 0 / 0 | 22, 59, 98 |
| [scripts/check-architecture.mts](../../scripts/check-architecture.mts) | 3 / 4 / 0 / 2 | 11, 52–54 |
| [scripts/check-migration-history.mts](../../scripts/check-migration-history.mts) | 1 / 7 / 0 / 0 | 34, 38, 58, 63 |
| [scripts/check-pr-conventions.mts](../../scripts/check-pr-conventions.mts) | 1 / 1 / 0 / 0 | 79 |
| [scripts/colors.mts](../../scripts/colors.mts) | 1 / 1 / 0 / 0 | 98 |
| [scripts/lib/read-only.mts](../../scripts/lib/read-only.mts) | 0 / 1 / 0 / 0 | 18 |
| [src/app/CampusScreen.tsx](../../src/app/CampusScreen.tsx) | 7 / 4 / 5 / 4 | 32, 85, 98–99, 103–104, 108 |
| [src/app/useCampusNavigation.ts](../../src/app/useCampusNavigation.ts) | 1 / 1 / 0 / 0 | 48 |
| [src/app/useCampusPosting.ts](../../src/app/useCampusPosting.ts) | 9 / 14 / 2 / 3 | 21, 51, 67, 75–76, 80–82, 88, 95, 98, 102–103 |
| [src/app/useDemoCampusRefresh.ts](../../src/app/useDemoCampusRefresh.ts) | 0 / 1 / 0 / 0 | 15 |
| [src/app/usePostNavigation.ts](../../src/app/usePostNavigation.ts) | 0 / 1 / 0 / 0 | 20 |
| [src/data/demo/account.ts](../../src/data/demo/account.ts) | 1 / 5 / 1 / 0 | 13, 20, 79, 102, 107 |
| [src/data/demo/auth.ts](../../src/data/demo/auth.ts) | 0 / 1 / 0 / 0 | 24 |
| [src/data/demo/network.ts](../../src/data/demo/network.ts) | 1 / 3 / 1 / 0 | 4, 6 |
| [src/data/demo/photos.ts](../../src/data/demo/photos.ts) | 2 / 1 / 1 / 0 | 7, 10 |
| [src/data/images/imageMetadata.ts](../../src/data/images/imageMetadata.ts) | 1 / 1 / 0 / 0 | 35 |
| [src/data/images/imageProcessor.ts](../../src/data/images/imageProcessor.ts) | 8 / 13 / 1 / 1 | 27, 75, 106, 118, 156, 204–205, 208–209, 218, 245, 248, 250, 264 |
| [src/data/images/webpEncoder.worker.ts](../../src/data/images/webpEncoder.worker.ts) | 0 / 1 / 0 / 0 | 8 |
| [src/data/profiles.ts](../../src/data/profiles.ts) | 1 / 2 / 0 / 0 | 15–16 |
| [src/features/account/AccountDialogs.tsx](../../src/features/account/AccountDialogs.tsx) | 1 / 1 / 1 / 0 | 7, 25 |
| [src/features/account/AccountSettingsDialog.tsx](../../src/features/account/AccountSettingsDialog.tsx) | 7 / 24 / 2 / 0 | 40, 46, 50, 52, 62, 84–85, 88, 90, 106, 108, 117–118, 134, 150, 164, 214, 225–226, 248 |
| [src/features/account/AppHeader.tsx](../../src/features/account/AppHeader.tsx) | 2 / 3 / 2 / 2 | 26, 28, 31, 36–37 |
| [src/features/account/DeleteAccountForm.tsx](../../src/features/account/DeleteAccountForm.tsx) | 6 / 5 / 1 / 5 | 12, 44–46, 50–54, 62, 146 |
| [src/features/account/FacultyField.tsx](../../src/features/account/FacultyField.tsx) | 0 / 4 / 0 / 0 | 17, 19, 30, 43 |
| [src/features/account/LoginDialog.tsx](../../src/features/account/LoginDialog.tsx) | 11 / 14 / 1 / 2 | 22, 132, 150, 191, 193, 222, 233, 242, 250, 265–266, 296, 364, 447 |
| [src/features/account/NicknameField.tsx](../../src/features/account/NicknameField.tsx) | 1 / 0 / 0 / 0 | 文の一部。HTML 参照 |
| [src/features/account/ProfileDialog.tsx](../../src/features/account/ProfileDialog.tsx) | 2 / 3 / 0 / 1 | 17, 25, 32, 57 |
| [src/features/account/account.ts](../../src/features/account/account.ts) | 1 / 2 / 0 / 0 | 100, 115 |
| [src/features/account/accountDeletion.ts](../../src/features/account/accountDeletion.ts) | 2 / 6 / 0 / 0 | 11–13, 18, 26, 30 |
| [src/features/account/authFailure.ts](../../src/features/account/authFailure.ts) | 0 / 1 / 0 / 0 | 2 |
| [src/features/account/passkeys.ts](../../src/features/account/passkeys.ts) | 0 / 1 / 0 / 0 | 41 |
| [src/features/account/useAccount.ts](../../src/features/account/useAccount.ts) | 0 / 3 / 0 / 0 | 18, 22, 25 |
| [src/features/account/useAccountDialogs.ts](../../src/features/account/useAccountDialogs.ts) | 3 / 6 / 0 / 2 | 38, 40–42, 80, 89 |
| [src/features/auth/AuthContext.ts](../../src/features/auth/AuthContext.ts) | 1 / 1 / 0 / 0 | 34 |
| [src/features/auth/authStorage.ts](../../src/features/auth/authStorage.ts) | 0 / 1 / 0 / 0 | 47 |
| [src/features/campus/BuildingCounts.tsx](../../src/features/campus/BuildingCounts.tsx) | 0 / 1 / 0 / 0 | 9 |
| [src/features/campus/BuildingDataForm.tsx](../../src/features/campus/BuildingDataForm.tsx) | 0 / 4 / 0 / 0 | 53, 63, 92 |
| [src/features/campus/BuildingDetailsPanel.tsx](../../src/features/campus/BuildingDetailsPanel.tsx) | 11 / 13 / 2 / 7 | 80, 267–271, 278–281 |
| [src/features/campus/BuildingRooms.tsx](../../src/features/campus/BuildingRooms.tsx) | 6 / 14 / 5 / 4 | 76, 83, 94, 104, 115, 164, 172, 174, 193, 218, 255, 293, 307, 309–310 |
| [src/features/campus/CampusDetails.tsx](../../src/features/campus/CampusDetails.tsx) | 4 / 3 / 1 / 2 | 30–31, 66, 73, 82 |
| [src/features/campus/CampusDirectory.tsx](../../src/features/campus/CampusDirectory.tsx) | 0 / 6 / 0 / 0 | 33, 39, 57–58, 80, 90 |
| [src/features/campus/buildings.ts](../../src/features/campus/buildings.ts) | 3 / 7 / 0 / 0 | 70–71, 74, 76, 81, 84–85 |
| [src/features/campus/useBuildingPosts.ts](../../src/features/campus/useBuildingPosts.ts) | 1 / 2 / 0 / 1 | 30, 84–85 |
| [src/features/campus/useCampusBuildings.ts](../../src/features/campus/useCampusBuildings.ts) | 1 / 3 / 1 / 1 | 43–44 |
| [src/features/campus/useCampusPanel.ts](../../src/features/campus/useCampusPanel.ts) | 0 / 3 / 0 / 0 | 30, 33–34 |
| [src/features/map/CampusMap.tsx](../../src/features/map/CampusMap.tsx) | 10 / 9 / 3 / 2 | 90, 96–97, 104, 116, 122, 126, 132, 140, 161, 224, 255 |
| [src/features/photos/PhotoViewer.tsx](../../src/features/photos/PhotoViewer.tsx) | 0 / 1 / 0 / 0 | 34 |
| [src/features/photos/RoomPhotos.ts](../../src/features/photos/RoomPhotos.ts) | 2 / 3 / 1 / 0 | 22, 24, 33, 58 |
| [src/features/photos/photoReferences.ts](../../src/features/photos/photoReferences.ts) | 1 / 1 / 0 / 0 | 3 |
| [src/features/photos/photoRemoval.ts](../../src/features/photos/photoRemoval.ts) | 2 / 3 / 0 / 0 | 27–28, 32 |
| [src/features/photos/photoUpload.ts](../../src/features/photos/photoUpload.ts) | 4 / 9 / 0 / 2 | 27, 31, 44, 56, 85–86, 95 |
| [src/features/photos/useRoomPhotos.ts](../../src/features/photos/useRoomPhotos.ts) | 1 / 3 / 0 / 0 | 42, 49, 58 |
| [src/features/photos/utils/photoOrder.ts](../../src/features/photos/utils/photoOrder.ts) | 0 / 1 / 0 / 0 | 19 |
| [src/features/requests/RequestForm.tsx](../../src/features/requests/RequestForm.tsx) | 1 / 4 / 0 / 0 | 55, 64, 88, 103 |
| [src/features/requests/RequestHistory.tsx](../../src/features/requests/RequestHistory.tsx) | 0 / 3 / 0 / 0 | 49, 66–67 |
| [src/features/requests/Requests.tsx](../../src/features/requests/Requests.tsx) | 2 / 4 / 1 / 1 | 23, 30, 42, 45, 47 |
| [src/features/requests/changeRequests.ts](../../src/features/requests/changeRequests.ts) | 3 / 2 / 1 / 1 | 28, 32–33, 35 |
| [src/features/requests/options.ts](../../src/features/requests/options.ts) | 0 / 2 / 0 / 0 | 13, 18 |
| [src/features/requests/useRoomDependencies.ts](../../src/features/requests/useRoomDependencies.ts) | 0 / 1 / 1 / 0 | 11–12 |
| [src/features/reviews/ReviewForm.tsx](../../src/features/reviews/ReviewForm.tsx) | 3 / 9 / 0 / 0 | 47, 58, 62, 64, 67, 75, 83, 110, 157 |
| [src/features/reviews/ReviewLike.tsx](../../src/features/reviews/ReviewLike.tsx) | 0 / 1 / 0 / 0 | 19 |
| [src/features/reviews/ReviewList.tsx](../../src/features/reviews/ReviewList.tsx) | 6 / 9 / 2 / 3 | 29, 37, 39, 47, 63–64, 67, 80, 102, 111 |
| [src/features/reviews/RoomReviews.tsx](../../src/features/reviews/RoomReviews.tsx) | 0 / 1 / 0 / 0 | 58 |
| [src/features/reviews/reviewDeletion.ts](../../src/features/reviews/reviewDeletion.ts) | 1 / 1 / 0 / 0 | 27 |
| [src/features/reviews/reviewLikes.ts](../../src/features/reviews/reviewLikes.ts) | 1 / 1 / 0 / 0 | 文の一部。HTML 参照 |
| [src/features/reviews/reviews.ts](../../src/features/reviews/reviews.ts) | 0 / 4 / 0 / 0 | 24, 27, 85, 112 |
| [src/features/reviews/useCampusReviews.ts](../../src/features/reviews/useCampusReviews.ts) | 1 / 5 / 0 / 0 | 36, 40–41, 45, 52 |
| [src/features/reviews/useReviewOverview.ts](../../src/features/reviews/useReviewOverview.ts) | 0 / 1 / 0 / 0 | 13 |
| [src/features/room-access/AcademicUnitPicker.tsx](../../src/features/room-access/AcademicUnitPicker.tsx) | 0 / 1 / 0 / 0 | 60 |
| [src/features/room-access/RoomAccessFields.tsx](../../src/features/room-access/RoomAccessFields.tsx) | 0 / 2 / 0 / 0 | 18, 20 |
| [src/features/room-access/WeeklyHours.tsx](../../src/features/room-access/WeeklyHours.tsx) | 5 / 9 / 2 / 1 | 25, 104, 109, 123, 130, 138, 183, 200, 226 |
| [src/features/room-access/roomAccess.ts](../../src/features/room-access/roomAccess.ts) | 2 / 4 / 0 / 0 | 11, 71–72, 90 |
| [src/features/room-access/useBuildingAvailability.ts](../../src/features/room-access/useBuildingAvailability.ts) | 0 / 1 / 0 / 0 | 26 |
| [src/features/room-access/utils/weeklyHours.ts](../../src/features/room-access/utils/weeklyHours.ts) | 0 / 1 / 0 / 0 | 44 |
| [src/shared/components/PostDialogs.tsx](../../src/shared/components/PostDialogs.tsx) | 0 / 2 / 0 / 0 | 24, 44 |
| [src/shared/hooks/useMediaQuery.ts](../../src/shared/hooks/useMediaQuery.ts) | 1 / 0 / 1 / 1 | 15–16 |
| [src/shared/hooks/useMinuteClock.ts](../../src/shared/hooks/useMinuteClock.ts) | 1 / 1 / 0 / 0 | 10 |
| [src/shared/lib/database.types.ts](../../src/shared/lib/database.types.ts) | 1 / 0 / 0 / 1 | 635 |
| [src/shared/utils/nickname.ts](../../src/shared/utils/nickname.ts) | 0 / 1 / 0 / 0 | 17 |
| [supabase/functions/delete-account/handler.ts](../../supabase/functions/delete-account/handler.ts) | 0 / 3 / 0 / 0 | 108, 112, 122 |
