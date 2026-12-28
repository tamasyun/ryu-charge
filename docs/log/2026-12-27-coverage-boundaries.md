# 境界値と権限のテスト結果

[前回の計測](2026-12-27-coverage-followup.md)から Vitest を45件追加した。関数は100%に到達し、文・分岐・行は未達。前回の127ファイルをすべて維持し、写真読み込みを共通化した1ファイルを加えた。重複を統合したため、文・関数・行の総数は減った。計測対象の縮小、無視コメント、既存テストの削除は行っていない。

| 指標 | 移行前 | 前回 | 今回 | 未実行 | CI 下限 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 文 | 49.21% | 96.38% | 98.37% (4051/4118) | 67 | 97% |
| 分岐 | 46.11% | 91.61% | 93.48% (3330/3562) | 232 | 92% |
| 関数 | 48.79% | 96.08% | 100% (994/994) | 0 | 98% |
| 行 | 52.12% | 98.52% | 99.96% (3326/3327) | 1 | 99% |

[計測手順と範囲](../reference/ci-and-browser-tests.md#カバレッジ) · [構成の変更と設計判断](2026-12-26-refactoring.md#構成と責務) · [機能の依存方向](../design-docs/feature-dependencies.md)

## 検証内容

- 認証と権限では、学外アカウントでの投稿拒否、プロフィールの取得中・失敗・未設定、管理者判定の成功と失敗、送信直前に期限切れになった CAPTCHA、パスキー管理を離れた後に届く応答を確認した。認証状態の差し替えにはテスト用のセッションを使った。
- 教室の編集期限を画面を開いたまま1ミリ秒前から期限ちょうどまで進めて操作の消失を確認した。複数時間帯の選択、デモでの利用時間と教室の登録、レビューの並び替えと削除拒否、投稿権限を失った画面も検証した。
- スマートフォン幅で TouchEvent を順に送ってパネルを閉じた。Leaflet では地図のサイズ変更、拡大中の移動予約とドラッグによる取り消しを確認した。実機の指操作は未確認。
- 写真ではデコード寸法の不一致、読み込みの30秒制限、変換後の申請写真の上限、登録内容の不整合時の回収、破損した回収記録の保持を検証した。デモと申請の FileReader 処理を共通化し、読み込み中断時にも失敗を返すようにした。
- 実行済みの行に残る未検証の処理を把握するため、HTTP の送信先・メソッド、回収対象のパス、送信されなかった件数、状態の復帰を検証した。例えば写真の保存先にレビュー行を渡した場合、5ファイルを回収して INSERT を行わないことを確認する。

## ローカルでの確認

Node.js 25.1.0 を使用。本番 DB・RLS は変更していない。GitHub Actions の Node.js 24、実サービスでのメール配信・認証、Deno 実機は未確認。

- npm run lint と npm run typecheck は成功。循環依存なし。npm run test:coverage は67ファイル420件成功。npm test の先頭の計測でも同じ値を得た。
- npm test は Vitest 420件、DB 等10件、Chromium・WebKit のブラウザーテスト74件の合計504件成功。PC、スマートフォン幅、横向き、地図、履歴、写真操作を確認した。npm run build も成功。
- 最終版の一時コピーで src/features/map を取り外し、CampusScreen の接続だけを変更した。循環依存検査、型チェック、ビルド、残る features と shared の45ファイル271件が成功。地図操作を前提とするアプリ全体のテストはこのコピーでは実行していない。
- 当初、地図を除いたコピーと全体テストを同時に実行した際に AppAccount と AppMobileList が5秒でタイムアウトし、後続のテストにも影響した。単独で順番に実行すると成功した。両ファイルで重複していた App の動的 import を静的 import にまとめた。タイムアウト値やアサーションは変更していない。高負荷での並行実行の安定性は未確認。
- TypeScript は218/218ファイル（ts 82、tsx 86、mts 50）。明示的な any、非 null アサーション、通常の型アサーションは0件。as const は前回の29件に、[プロフィール状態](../../src/app/CampusScreen.browser.test.tsx#L258)と[画像の寸法プロパティ](../../src/data/images/tests/processing.browser.test.tsx#L148)をリテラル型に保つ2件を加えた。

## 未達の理由と次の検証

1. 未実行の1行は [自動生成された Constants](../../src/shared/lib/database.types.ts#L635)。現行の public.Enums は空で、アプリは型だけを参照する。生成物は編集せず、空の定数を読み込むだけのテストも追加していない。列挙型が導入された場合は、実際のスキーマとクライアントが受け取る値の整合性を検証する。
2. アカウント設定は20分岐、ログインは12分岐が残る。処理中は UI が操作を防ぐ経路と、認証や設定変更の応答が画面切り替えと競合する経路を区別する。パスキー名の欠落、登録失敗、認証処理中の離脱と再試行を優先する。
3. 教室表示は12分岐、投稿の制御・レビュー入力・曜日別時間帯は各9分岐。選択対象の消失、利用時間を取得できない場合の一覧、編集中にデータが更新された場合の操作を検証する。実際の親コンポーネントが許可しない状態は、型や責務の見直しを先に行う。
4. 画像変換は11分岐、アップロードは7分岐。ブラウザーが返す画像形式、Canvas を取得できない環境、再デコード時の不一致や回収の部分失敗が残る。読み込み成功時に文字列以外の値が返る場合の防御も未実行。外部入力に対する防御は維持する。
5. 地図とマイグレーション履歴検査は各7分岐。位置情報の購読終了後の通知、地図移動の競合、履歴の形式差を再現する。下表の行番号を起点に HTML レポートで同じ行内の未実行の式も確認する。

## ファイル別の未達箇所

128ファイル中、いずれかが未達の71ファイルを示す。件数は coverage-summary.json、位置は lcov.info に基づく。位置には行が実行済みでも未実行の分岐が含まれる。

| ファイル | 未実行の文 / 分岐 / 関数 / 行 | 対象行 |
| --- | ---: | --- |
| [scripts/audit-photo-storage.mts](../../scripts/audit-photo-storage.mts) | 1 / 3 / 0 / 0 | 22, 59, 98 |
| [scripts/check-architecture.mts](../../scripts/check-architecture.mts) | 0 / 1 / 0 / 0 | 11 |
| [scripts/check-migration-history.mts](../../scripts/check-migration-history.mts) | 1 / 7 / 0 / 0 | 34, 38, 58, 63 |
| [scripts/check-pr-conventions.mts](../../scripts/check-pr-conventions.mts) | 1 / 1 / 0 / 0 | 79 |
| [scripts/colors.mts](../../scripts/colors.mts) | 1 / 1 / 0 / 0 | 98 |
| [scripts/lib/read-only.mts](../../scripts/lib/read-only.mts) | 0 / 1 / 0 / 0 | 18 |
| [src/app/CampusScreen.tsx](../../src/app/CampusScreen.tsx) | 1 / 1 / 0 / 0 | 108 |
| [src/app/useCampusNavigation.ts](../../src/app/useCampusNavigation.ts) | 1 / 1 / 0 / 0 | 48 |
| [src/app/useCampusPosting.ts](../../src/app/useCampusPosting.ts) | 3 / 9 / 0 / 0 | 21, 51, 67, 76, 82, 88, 95, 102–103 |
| [src/app/useDemoCampusRefresh.ts](../../src/app/useDemoCampusRefresh.ts) | 0 / 1 / 0 / 0 | 15 |
| [src/app/usePostNavigation.ts](../../src/app/usePostNavigation.ts) | 0 / 1 / 0 / 0 | 20 |
| [src/data/demo/account.ts](../../src/data/demo/account.ts) | 0 / 3 / 0 / 0 | 79, 102, 107 |
| [src/data/demo/auth.ts](../../src/data/demo/auth.ts) | 0 / 1 / 0 / 0 | 24 |
| [src/data/images/imageMetadata.ts](../../src/data/images/imageMetadata.ts) | 1 / 1 / 0 / 0 | 35 |
| [src/data/images/imageProcessor.ts](../../src/data/images/imageProcessor.ts) | 5 / 11 / 0 / 0 | 27, 75, 156, 204–205, 218, 245, 248, 250, 264 |
| [src/data/images/readImageDataUrl.ts](../../src/data/images/readImageDataUrl.ts) | 1 / 1 / 0 / 0 | 6 |
| [src/data/images/webpEncoder.worker.ts](../../src/data/images/webpEncoder.worker.ts) | 0 / 1 / 0 / 0 | 8 |
| [src/data/profiles.ts](../../src/data/profiles.ts) | 1 / 2 / 0 / 0 | 15–16 |
| [src/features/account/AccountSettingsDialog.tsx](../../src/features/account/AccountSettingsDialog.tsx) | 5 / 20 / 0 / 0 | 40, 46, 50, 52, 62, 84–85, 88, 90, 106, 108, 118, 134, 150, 164, 214, 225–226, 248 |
| [src/features/account/AppHeader.tsx](../../src/features/account/AppHeader.tsx) | 0 / 1 / 0 / 0 | 31 |
| [src/features/account/DeleteAccountForm.tsx](../../src/features/account/DeleteAccountForm.tsx) | 1 / 4 / 0 / 0 | 12, 50, 62, 146 |
| [src/features/account/FacultyField.tsx](../../src/features/account/FacultyField.tsx) | 0 / 3 / 0 / 0 | 19, 30, 43 |
| [src/features/account/LoginDialog.tsx](../../src/features/account/LoginDialog.tsx) | 8 / 12 / 0 / 0 | 22, 132, 191, 193, 222, 233, 242, 250, 265–266, 364, 447 |
| [src/features/account/ProfileDialog.tsx](../../src/features/account/ProfileDialog.tsx) | 1 / 2 / 0 / 0 | 25, 57 |
| [src/features/account/account.ts](../../src/features/account/account.ts) | 1 / 2 / 0 / 0 | 100, 115 |
| [src/features/account/accountDeletion.ts](../../src/features/account/accountDeletion.ts) | 2 / 6 / 0 / 0 | 11–13, 18, 26, 30 |
| [src/features/account/authFailure.ts](../../src/features/account/authFailure.ts) | 0 / 1 / 0 / 0 | 2 |
| [src/features/account/passkeys.ts](../../src/features/account/passkeys.ts) | 0 / 1 / 0 / 0 | 41 |
| [src/features/account/useAccount.ts](../../src/features/account/useAccount.ts) | 0 / 3 / 0 / 0 | 18, 22, 25 |
| [src/features/account/useAccountDialogs.ts](../../src/features/account/useAccountDialogs.ts) | 0 / 4 / 0 / 0 | 38, 41, 80, 89 |
| [src/features/auth/AuthContext.ts](../../src/features/auth/AuthContext.ts) | 1 / 1 / 0 / 0 | 34 |
| [src/features/auth/authStorage.ts](../../src/features/auth/authStorage.ts) | 0 / 1 / 0 / 0 | 47 |
| [src/features/campus/BuildingDataForm.tsx](../../src/features/campus/BuildingDataForm.tsx) | 0 / 4 / 0 / 0 | 53, 63, 92 |
| [src/features/campus/BuildingDetailsPanel.tsx](../../src/features/campus/BuildingDetailsPanel.tsx) | 1 / 4 / 0 / 0 | 80, 268, 279, 281 |
| [src/features/campus/BuildingRooms.tsx](../../src/features/campus/BuildingRooms.tsx) | 1 / 12 / 0 / 0 | 76, 94, 104, 115, 164, 218, 293, 307, 309–310 |
| [src/features/campus/CampusDirectory.tsx](../../src/features/campus/CampusDirectory.tsx) | 0 / 2 / 0 / 0 | 58, 80 |
| [src/features/campus/buildings.ts](../../src/features/campus/buildings.ts) | 2 / 6 / 0 / 0 | 70–71, 74, 76, 84–85 |
| [src/features/campus/useBuildingPosts.ts](../../src/features/campus/useBuildingPosts.ts) | 0 / 1 / 0 / 0 | 30 |
| [src/features/campus/useCampusBuildings.ts](../../src/features/campus/useCampusBuildings.ts) | 0 / 3 / 0 / 0 | 43 |
| [src/features/campus/useCampusPanel.ts](../../src/features/campus/useCampusPanel.ts) | 0 / 3 / 0 / 0 | 30, 33–34 |
| [src/features/map/CampusMap.tsx](../../src/features/map/CampusMap.tsx) | 5 / 7 / 0 / 0 | 90, 116, 122, 132, 140, 224, 255 |
| [src/features/photos/PhotoViewer.tsx](../../src/features/photos/PhotoViewer.tsx) | 0 / 1 / 0 / 0 | 34 |
| [src/features/photos/RoomPhotos.ts](../../src/features/photos/RoomPhotos.ts) | 1 / 2 / 0 / 0 | 24, 58 |
| [src/features/photos/photoReferences.ts](../../src/features/photos/photoReferences.ts) | 1 / 1 / 0 / 0 | 3 |
| [src/features/photos/photoRemoval.ts](../../src/features/photos/photoRemoval.ts) | 2 / 3 / 0 / 0 | 27–28, 32 |
| [src/features/photos/photoUpload.ts](../../src/features/photos/photoUpload.ts) | 1 / 7 / 0 / 0 | 44, 56, 95 |
| [src/features/photos/useRoomPhotos.ts](../../src/features/photos/useRoomPhotos.ts) | 1 / 3 / 0 / 0 | 42, 49, 58 |
| [src/features/photos/utils/photoOrder.ts](../../src/features/photos/utils/photoOrder.ts) | 0 / 1 / 0 / 0 | 19 |
| [src/features/requests/RequestForm.tsx](../../src/features/requests/RequestForm.tsx) | 1 / 4 / 0 / 0 | 55, 64, 88, 103 |
| [src/features/requests/RequestHistory.tsx](../../src/features/requests/RequestHistory.tsx) | 0 / 3 / 0 / 0 | 49, 66–67 |
| [src/features/requests/Requests.tsx](../../src/features/requests/Requests.tsx) | 1 / 4 / 0 / 0 | 23, 30, 42, 47 |
| [src/features/requests/options.ts](../../src/features/requests/options.ts) | 0 / 2 / 0 / 0 | 13, 18 |
| [src/features/reviews/ReviewForm.tsx](../../src/features/reviews/ReviewForm.tsx) | 3 / 9 / 0 / 0 | 47, 58, 62, 64, 67, 75, 83, 110, 157 |
| [src/features/reviews/ReviewLike.tsx](../../src/features/reviews/ReviewLike.tsx) | 0 / 1 / 0 / 0 | 19 |
| [src/features/reviews/ReviewList.tsx](../../src/features/reviews/ReviewList.tsx) | 2 / 4 / 0 / 0 | 29, 37, 39, 64 |
| [src/features/reviews/RoomReviews.tsx](../../src/features/reviews/RoomReviews.tsx) | 0 / 1 / 0 / 0 | 58 |
| [src/features/reviews/reviewDeletion.ts](../../src/features/reviews/reviewDeletion.ts) | 1 / 1 / 0 / 0 | 27 |
| [src/features/reviews/reviewLikes.ts](../../src/features/reviews/reviewLikes.ts) | 1 / 1 / 0 / 0 | 文の一部。HTML 参照 |
| [src/features/reviews/reviews.ts](../../src/features/reviews/reviews.ts) | 0 / 4 / 0 / 0 | 24, 27, 85, 112 |
| [src/features/reviews/useCampusReviews.ts](../../src/features/reviews/useCampusReviews.ts) | 1 / 5 / 0 / 0 | 36, 40–41, 45, 52 |
| [src/features/reviews/useReviewOverview.ts](../../src/features/reviews/useReviewOverview.ts) | 0 / 1 / 0 / 0 | 13 |
| [src/features/room-access/AcademicUnitPicker.tsx](../../src/features/room-access/AcademicUnitPicker.tsx) | 0 / 1 / 0 / 0 | 60 |
| [src/features/room-access/RoomAccessFields.tsx](../../src/features/room-access/RoomAccessFields.tsx) | 0 / 2 / 0 / 0 | 18, 20 |
| [src/features/room-access/WeeklyHours.tsx](../../src/features/room-access/WeeklyHours.tsx) | 3 / 9 / 0 / 0 | 25, 104, 109, 123, 130, 183, 200, 226 |
| [src/features/room-access/roomAccess.ts](../../src/features/room-access/roomAccess.ts) | 1 / 4 / 0 / 0 | 11, 71–72, 90 |
| [src/features/room-access/utils/weeklyHours.ts](../../src/features/room-access/utils/weeklyHours.ts) | 0 / 1 / 0 / 0 | 44 |
| [src/shared/components/PostDialogs.tsx](../../src/shared/components/PostDialogs.tsx) | 0 / 2 / 0 / 0 | 24, 44 |
| [src/shared/hooks/useMinuteClock.ts](../../src/shared/hooks/useMinuteClock.ts) | 1 / 1 / 0 / 0 | 10 |
| [src/shared/lib/database.types.ts](../../src/shared/lib/database.types.ts) | 1 / 0 / 0 / 1 | 635 |
| [src/shared/utils/nickname.ts](../../src/shared/utils/nickname.ts) | 0 / 1 / 0 / 0 | 17 |
| [supabase/functions/delete-account/handler.ts](../../supabase/functions/delete-account/handler.ts) | 0 / 3 / 0 / 0 | 108, 112, 122 |
