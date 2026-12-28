# 琉CHARGE リファクタリング検証記録

基準は e529538。作業ブランチは `refactor/feature-typescript`。ローカルの作業結果を記録する。PR 前に Issue との対応とブランチ名を整理する。

## 構成と責務

| 変更前 | 変更後 |
| --- | --- |
| src/components、hooks、services、utils、auth、config、lib、demo | src/app、features、data、shared |
| tests/unit・ui に機能単位と横断テストが混在 | 機能内の tests と app、data、shared の近くに配置。複数機能・運用・Edge 関連、DB、ブラウザーはルートの tests |
| App.jsx 294行。選択、ログイン後の復帰、投稿、パネル、エラーと画面構成 | App.tsx 11行。AppProviders と CampusScreen の組み合わせ |
| main.jsx 24行。起動、StrictMode、分割ファイル取得失敗時の復帰 | main.tsx 26行。既存の起動処理を維持し、マウント先の欠落を明示的に検出 |

[機能別の分割と依存表](../design-docs/feature-dependencies.md) · [React と設計手法の比較](../reference/frontend-build.md#ルートと機能の境界) · [データの取得と更新](../system/architecture.md#認証と取得データの状態)

`CampusScreen` は128行で選択中の画面、検索条件、エラー表示を組み合わせる。選択と履歴は useCampusSelection、パネルと遷移は useCampusPanel・useCampusNavigation、投稿と復帰は useCampusPosting・usePostingIntent、未保存時の確認は usePostNavigation に分けた。認証購読とキャッシュの破棄は AuthProvider、デモの再取得は useDemoCampusRefresh が扱う。地図は app で組み立てて campus に渡す。

## TypeScript

Git の管理対象と追加予定のソースをファイル数で集計した。生成済み DB 型、テスト、開発ツール、設定も含み、依存パッケージとビルド成果物は数えない。

| 時点 | .js | .jsx | .mjs | .ts | .tsx | .mts | TypeScript |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 変更前 | 62 | 54 | 36 | 5 | 0 | 0 | 5/157 (3.18%) |
| 変更後 | 0 | 0 | 0 | 81 | 62 | 45 | 188/188 (100%) |

TypeScript の構文木で明示的な any、非 null アサーション、通常の型アサーションは各0件。型検査抑止コメントも0件。as const は21件で、列名・表示モード・画像形式・テストケースのタプルのリテラル型を保存する。生成型末尾の Constants も含む。下表の行番号はこの時点のソースを参照する。

| as const の場所 | 行 |
| --- | --- |
| [scripts/audit-photo-storage.mts](../../scripts/audit-photo-storage.mts) | 24 |
| [src/app/usePostingIntent.test.tsx](../../src/app/usePostingIntent.test.tsx) | 19 |
| [src/data/images/imageProcessor.ts](../../src/data/images/imageProcessor.ts) | 67 |
| [src/features/account/AccountSettingsDialog.tsx](../../src/features/account/AccountSettingsDialog.tsx) | 89, 89 |
| [src/features/account/LoginDialog.tsx](../../src/features/account/LoginDialog.tsx) | 314 |
| [src/features/account/tests/LoginDialog.test.tsx](../../src/features/account/tests/LoginDialog.test.tsx) | 119, 143, 198, 288 |
| [src/features/campus/BuildingRooms.tsx](../../src/features/campus/BuildingRooms.tsx) | 113 |
| [src/features/photos/photoUpload.ts](../../src/features/photos/photoUpload.ts) | 20 |
| [src/shared/lib/database.types.ts](../../src/shared/lib/database.types.ts) | 639 |
| [tests/browser/campusMap.test.mts](../../tests/browser/campusMap.test.mts) | 53, 145, 383, 457, 594 |
| [tests/browser/demoBrowser.test.mts](../../tests/browser/demoBrowser.test.mts) | 108, 281 |
| [tests/browser/photoViewer.test.mts](../../tests/browser/photoViewer.test.mts) | 72 |

## カバレッジ

変更前には統合計測がなかった。既存単体テストの実行を Vitest に揃え、実装の移行前に159件で測った。変更後は219件。いずれも src、scripts、supabase/functions の実装が対象。PGlite と Playwright の実行分は含めない。分割・型移行で母数が変化したので、実行件数も併記する。

| 指標 | 変更前 | 変更後 | 未実行 |
| --- | ---: | ---: | ---: |
| Statements | 49.21% (1861/3781) | 63.31% (2508/3961) | 1453 |
| Branches | 46.11% (1441/3125) | 58.75% (2071/3525) | 1454 |
| Functions | 48.79% (466/955) | 62.38% (612/981) | 369 |
| Lines | 52.12% (1620/3108) | 66.13% (2160/3266) | 1106 |

**4指標とも目標の100%に未達。** 保存の成功・拒否・件数ゼロ、旧スキーマへの切り替え、不正な時間帯、レビュー重複、500文字の境界、送信中の再操作、ログイン後の復帰、履歴、曜日のコピー、写真URLの優先順位などを検証した。例外時は後続の書き込みや画面遷移が起こらないことも確認する。[測定とCI](../reference/ci-and-browser-tests.md#カバレッジ)

### 未達の理由と優先する検証

1. CampusMap と BuildingRooms は統合テストで代替部品を使い、実物を別プロセスのブラウザーで操作している。両コンポーネントの Vitest の行は0%。位置情報の拒否後の復帰、購読解除、対象の切り替え、所有者と期限ごとの操作表示を実コンポーネントで追加検証する。
2. imageProcessor と Worker は Canvas、画像デコーダー、非同期メッセージに依存する。ブラウザー計測との対応付け、デコード中断・失敗・リソース解放の検証が残る。ブラウザーで通った操作を Vitest の結果に加算していない。
3. 投稿、プロフィール、写真と利用時間は、デモと通常ユーザーの両経路を網羅していない。保存中のログアウト、再取得失敗、画像回収、時間帯のドラッグ境界を追加する。
4. Edge のエントリーは Deno の起動、運用スクリプトは CLI や別プロセスでの検証が中心。環境変数欠落、送信失敗、CLI の終了コードと破損入力をローカルで計測する。本番での書き込みをテストに使わない。

### ファイル別の未達箇所

未実行数は文・分岐・関数・行の順。右欄は LCOV に記録された未実行行、分岐の開始行、関数の定義行の和集合。同じ行の未実行分岐が複数ある場合はまとめた。最新の分岐単位の情報は再計測後の coverage/lcov.info を参照する。

| ファイル | 未実行数 | 確認する行 |
| --- | --- | --- |
| [scripts/audit-photo-storage.mts](../../scripts/audit-photo-storage.mts) | 16 / 14 / 0 / 13 | 22–23, 31–33, 50, 59, 77–79, 87–89, 93–95, 98–99 |
| [scripts/check-architecture.mts](../../scripts/check-architecture.mts) | 51 / 32 / 9 / 34 | 5–8, 10–30, 35–41, 43, 45–47 |
| [scripts/check-migration-history.mts](../../scripts/check-migration-history.mts) | 55 / 47 / 6 / 41 | 6–8, 10–12, 14–16, 18–23, 25–39, 41–42, 45, 49–51, 56–60, 63–64 |
| [scripts/check-pr-conventions.mts](../../scripts/check-pr-conventions.mts) | 15 / 10 / 0 / 13 | 27, 42–49, 52, 56–58, 60–61 |
| [scripts/colors.mts](../../scripts/colors.mts) | 42 / 16 / 5 / 38 | 3–4, 6–12, 14–17, 22, 24–28, 30–34, 37–40, 42, 44–47, 51, 54, 74, 83–85 |
| [scripts/lib/read-only.mts](../../scripts/lib/read-only.mts) | 17 / 17 / 3 / 11 | 8–9, 13–15, 17–19, 24–25, 33, 37–41 |
| [src/app/CampusScreen.tsx](../../src/app/CampusScreen.tsx) | 23 / 23 / 10 / 16 | 32, 55–61, 85, 90–95, 97–99, 102–104, 108, 121 |
| [src/app/startup/AppStartup.tsx](../../src/app/startup/AppStartup.tsx) | 2 / 1 / 1 / 1 | 5, 9, 17 |
| [src/app/startup/StartupError.tsx](../../src/app/startup/StartupError.tsx) | 1 / 0 / 1 / 1 | 14 |
| [src/app/startup/clientEnvironment.ts](../../src/app/startup/clientEnvironment.ts) | 1 / 6 / 0 / 0 | 6, 11 |
| [src/app/useCampusNavigation.ts](../../src/app/useCampusNavigation.ts) | 17 / 7 / 4 / 13 | 18–26, 30, 48, 66–69, 72–74 |
| [src/app/useCampusPosting.ts](../../src/app/useCampusPosting.ts) | 27 / 26 / 6 / 19 | 21, 51, 61–67, 75–76, 79–83, 87–91, 95, 97–98, 102–104, 106 |
| [src/app/useDemoCampusRefresh.ts](../../src/app/useDemoCampusRefresh.ts) | 7 / 3 / 2 / 7 | 12, 14–16, 20–24 |
| [src/app/usePostNavigation.ts](../../src/app/usePostNavigation.ts) | 0 / 1 / 0 / 0 | 20 |
| [src/data/demo/account.ts](../../src/data/demo/account.ts) | 40 / 30 / 15 / 27 | 13, 20, 33–35, 55–58, 60–62, 64–65, 69–72, 74–81, 83–89, 102, 107, 120 |
| [src/data/demo/auth.ts](../../src/data/demo/auth.ts) | 0 / 1 / 0 / 0 | 24 |
| [src/data/demo/load.ts](../../src/data/demo/load.ts) | 4 / 0 / 1 / 4 | 7–11 |
| [src/data/demo/network.ts](../../src/data/demo/network.ts) | 1 / 3 / 1 / 0 | 4, 6 |
| [src/data/demo/photos.ts](../../src/data/demo/photos.ts) | 11 / 2 / 5 / 9 | 3–8, 10–11, 15–17 |
| [src/data/demo/session.ts](../../src/data/demo/session.ts) | 0 / 2 / 0 / 0 | 77, 94 |
| [src/data/images/heicDecoder.worker.ts](../../src/data/images/heicDecoder.worker.ts) | 6 / 0 / 1 / 6 | 1, 5–8, 10 |
| [src/data/images/imageMetadata.ts](../../src/data/images/imageMetadata.ts) | 3 / 7 / 0 / 0 | 20, 29, 31, 35, 42, 44, 49 |
| [src/data/images/imageProcessor.ts](../../src/data/images/imageProcessor.ts) | 128 / 74 / 26 / 100 | 24–25, 27, 37, 39, 44, 47, 50, 60, 75, 91–101, 103, 106–108, 110, 114–116, 118, 120, 124–125, 127–130, 132–134, 136–139, 141–143, 145, 149–151, 153, 155–162, 164–166, 168–171, 173–175, 177, 182, 184, 189–194, 199, 201–205, 208–209, 211–213, 218–219, 225–227, 230–235, 237–241, 243–245, 247–250, 255–257, 264, 266, 270–274, 276 |
| [src/data/images/webpEncoder.worker.ts](../../src/data/images/webpEncoder.worker.ts) | 8 / 2 / 2 / 7 | 1, 6–10, 12 |
| [src/data/profiles.ts](../../src/data/profiles.ts) | 2 / 3 / 0 / 0 | 10, 15–16 |
| [src/data/supabase.ts](../../src/data/supabase.ts) | 7 / 1 / 1 / 7 | 28–30, 32, 68–72 |
| [src/features/account/AccountDialogs.tsx](../../src/features/account/AccountDialogs.tsx) | 2 / 1 / 2 / 0 | 6–7, 25 |
| [src/features/account/AccountSettingsDialog.tsx](../../src/features/account/AccountSettingsDialog.tsx) | 29 / 51 / 11 / 16 | 20, 40, 46, 50, 52, 58, 62, 69, 84–85, 88–90, 106, 108, 117–118, 134, 148–157, 159–160, 164, 197–199, 212, 214–216, 218, 225–226, 235, 248 |
| [src/features/account/AppHeader.tsx](../../src/features/account/AppHeader.tsx) | 2 / 6 / 2 / 2 | 21, 26, 28, 31, 36–37 |
| [src/features/account/DeleteAccountForm.tsx](../../src/features/account/DeleteAccountForm.tsx) | 16 / 13 / 1 / 12 | 12, 44–46, 50–54, 62, 68, 77–80, 82, 92, 101–102, 110, 115, 146 |
| [src/features/account/FacultyField.tsx](../../src/features/account/FacultyField.tsx) | 0 / 4 / 0 / 0 | 17, 19, 30, 43 |
| [src/features/account/LoginDialog.tsx](../../src/features/account/LoginDialog.tsx) | 28 / 21 / 4 / 18 | 22, 29, 35–36, 55–56, 58–59, 132, 150, 155–157, 160–162, 191, 193, 215, 222, 233, 242, 250, 265–266, 296, 320–323, 354–357, 364, 447, 457 |
| [src/features/account/ProfileDialog.tsx](../../src/features/account/ProfileDialog.tsx) | 4 / 7 / 1 / 2 | 17, 25, 29, 32, 47, 50, 56–57 |
| [src/features/account/account.ts](../../src/features/account/account.ts) | 16 / 23 / 0 / 3 | 20, 27–28, 37, 48, 67, 76, 88–89, 97, 100, 102, 111, 115, 121–122 |
| [src/features/account/accountDeletion.ts](../../src/features/account/accountDeletion.ts) | 2 / 6 / 0 / 0 | 11–13, 18, 26, 30 |
| [src/features/account/authFailure.ts](../../src/features/account/authFailure.ts) | 0 / 1 / 0 / 0 | 2 |
| [src/features/account/passkeys.ts](../../src/features/account/passkeys.ts) | 2 / 6 / 0 / 1 | 11–13, 17, 41, 49 |
| [src/features/account/useAccount.ts](../../src/features/account/useAccount.ts) | 0 / 3 / 0 / 0 | 18, 22, 25 |
| [src/features/account/useAccountDialogs.ts](../../src/features/account/useAccountDialogs.ts) | 30 / 21 / 6 / 26 | 36–42, 44–45, 48–49, 52, 56, 66, 69–78, 80, 82, 88–91, 105, 107, 119 |
| [src/features/auth/AuthContext.ts](../../src/features/auth/AuthContext.ts) | 1 / 1 / 0 / 0 | 34 |
| [src/features/auth/authStorage.ts](../../src/features/auth/authStorage.ts) | 0 / 1 / 0 / 0 | 47 |
| [src/features/campus/AvailabilityFilter.tsx](../../src/features/campus/AvailabilityFilter.tsx) | 1 / 0 / 1 / 1 | 4 |
| [src/features/campus/BuildingCounts.tsx](../../src/features/campus/BuildingCounts.tsx) | 0 / 1 / 0 / 0 | 9 |
| [src/features/campus/BuildingDataForm.tsx](../../src/features/campus/BuildingDataForm.tsx) | 45 / 80 / 10 / 31 | 10–20, 23–25, 27–30, 49, 53, 57, 61–66, 72, 75–80, 84–85, 89–92, 101, 106, 112, 127, 142, 144, 146, 151–152, 154 |
| [src/features/campus/BuildingDetailsPanel.tsx](../../src/features/campus/BuildingDetailsPanel.tsx) | 55 / 119 / 10 / 38 | 51–52, 64, 67, 70–72, 75, 79–87, 91, 95–96, 103–105, 126–129, 131–132, 134–136, 141–147, 149–150, 153, 164, 170–171, 173–175, 198, 206, 215–216, 218, 220–221, 223–225, 228, 231, 236–237, 241, 244, 247, 263, 267–271, 278–281, 293, 295 |
| [src/features/campus/BuildingRooms.tsx](../../src/features/campus/BuildingRooms.tsx) | 86 / 141 / 31 / 77 | 23, 47–49, 51–54, 57, 59–60, 65–73, 75–76, 79, 81–84, 87–90, 93–95, 97–102, 104, 106–107, 111–118, 120–121, 128–132, 141, 143, 145–148, 151, 164, 167, 171–174, 180, 182, 193, 203–204, 210, 217–220, 226, 228, 234, 238–239, 243, 246, 250–251, 253, 255–256, 263, 270–271, 280, 283–287, 293, 299–300, 302, 304, 307–310, 314–315, 317–318 |
| [src/features/campus/CampusDetails.tsx](../../src/features/campus/CampusDetails.tsx) | 13 / 5 / 8 / 10 | 16–17, 30–31, 66, 73, 77, 82, 114–118, 128, 130 |
| [src/features/campus/CampusDirectory.tsx](../../src/features/campus/CampusDirectory.tsx) | 8 / 22 / 5 / 6 | 28–29, 33, 38–39, 53, 56–58, 62–64, 76, 78–80, 82, 90, 96, 98–99 |
| [src/features/campus/CampusLayout.tsx](../../src/features/campus/CampusLayout.tsx) | 0 / 1 / 0 / 0 | 13 |
| [src/features/campus/buildings.ts](../../src/features/campus/buildings.ts) | 6 / 13 / 0 / 6 | 7–9, 17–19, 29–31, 70–71, 74, 76, 80–81, 84–85, 89 |
| [src/features/campus/useBuildingPosts.ts](../../src/features/campus/useBuildingPosts.ts) | 46 / 38 / 3 / 37 | 30, 39, 42–45, 47, 51–57, 59–61, 64–69, 72–80, 82–86, 88, 90–91, 93–94 |
| [src/features/campus/useCampusBuildings.ts](../../src/features/campus/useCampusBuildings.ts) | 3 / 5 / 1 / 1 | 37–38, 43–44 |
| [src/features/campus/useCampusPanel.ts](../../src/features/campus/useCampusPanel.ts) | 3 / 4 / 3 / 2 | 24, 30, 33–34, 39, 45 |
| [src/features/map/CampusMap.tsx](../../src/features/map/CampusMap.tsx) | 178 / 92 / 37 / 155 | 26–30, 32–35, 37–38, 41–43, 46–49, 52–54, 56, 58, 60–62, 65–70, 73–82, 84–86, 89–92, 95–106, 111–117, 120–122, 126–127, 130–133, 136, 139–142, 145–146, 148–151, 156–162, 164, 166–169, 176–177, 179, 191–197, 199–204, 207–215, 217–220, 223–231, 234, 238–239, 241–242, 244–249, 252–258, 263–269, 273–278, 280–283, 287, 290, 296, 314–315 |
| [src/features/map/buildingMarkers.ts](../../src/features/map/buildingMarkers.ts) | 4 / 9 / 1 / 4 | 3, 9, 15–18 |
| [src/features/photos/PhotoLightbox.tsx](../../src/features/photos/PhotoLightbox.tsx) | 6 / 4 / 5 / 5 | 9, 12, 14, 16, 19, 29–30 |
| [src/features/photos/PhotoViewer.tsx](../../src/features/photos/PhotoViewer.tsx) | 7 / 8 / 4 / 5 | 8, 10, 13, 15, 17, 19–21, 25, 34 |
| [src/features/photos/RoomPhotos.ts](../../src/features/photos/RoomPhotos.ts) | 15 / 8 / 4 / 12 | 22, 24, 33, 42–49, 52, 54, 57–59 |
| [src/features/photos/photoReferences.ts](../../src/features/photos/photoReferences.ts) | 1 / 1 / 0 / 0 | 3 |
| [src/features/photos/photoRemoval.ts](../../src/features/photos/photoRemoval.ts) | 2 / 3 / 0 / 0 | 27–28, 32 |
| [src/features/photos/photoUpload.ts](../../src/features/photos/photoUpload.ts) | 13 / 24 / 3 / 9 | 24–29, 31, 35–37, 44, 56, 59, 77, 85–86, 95–96, 108 |
| [src/features/photos/useRoomPhotos.ts](../../src/features/photos/useRoomPhotos.ts) | 25 / 17 / 2 / 21 | 24–27, 29–31, 33–36, 38–43, 45, 47, 49, 51–53, 58 |
| [src/features/photos/utils/photoOrder.ts](../../src/features/photos/utils/photoOrder.ts) | 0 / 1 / 0 / 0 | 19 |
| [src/features/requests/RequestForm.tsx](../../src/features/requests/RequestForm.tsx) | 11 / 52 / 10 / 8 | 32–34, 39–41, 43, 54–55, 64–66, 68, 70, 72–74, 78–82, 84, 88, 91, 97, 99, 103, 106, 108 |
| [src/features/requests/RequestHistory.tsx](../../src/features/requests/RequestHistory.tsx) | 18 / 34 / 14 / 15 | 10, 20–22, 24, 34–35, 37–39, 43, 48–49, 55, 66–67, 72–74, 77–79, 81, 86–88, 90–91 |
| [src/features/requests/Requests.tsx](../../src/features/requests/Requests.tsx) | 3 / 7 / 1 / 2 | 23, 30, 42, 45, 47–48 |
| [src/features/requests/changeRequests.ts](../../src/features/requests/changeRequests.ts) | 15 / 5 / 5 / 11 | 25–33, 35–36, 40, 43, 60 |
| [src/features/requests/options.ts](../../src/features/requests/options.ts) | 4 / 7 / 0 / 2 | 9–10, 13–14, 18 |
| [src/features/requests/useRoomDependencies.ts](../../src/features/requests/useRoomDependencies.ts) | 0 / 1 / 1 / 0 | 11–12 |
| [src/features/reviews/ReviewForm.tsx](../../src/features/reviews/ReviewForm.tsx) | 38 / 33 / 4 / 32 | 30, 32, 41, 44–60, 62–64, 67–69, 74–83, 110, 120, 157, 171–172, 174, 200 |
| [src/features/reviews/ReviewLike.tsx](../../src/features/reviews/ReviewLike.tsx) | 0 / 1 / 0 / 0 | 19 |
| [src/features/reviews/ReviewList.tsx](../../src/features/reviews/ReviewList.tsx) | 21 / 15 / 6 / 18 | 28–37, 39, 41–42, 47, 57, 63–65, 67–70, 74, 80, 102–103, 111 |
| [src/features/reviews/RoomReviews.tsx](../../src/features/reviews/RoomReviews.tsx) | 0 / 5 / 0 / 0 | 46, 50, 57–58, 70 |
| [src/features/reviews/reviewDeletion.ts](../../src/features/reviews/reviewDeletion.ts) | 1 / 1 / 0 / 0 | 27 |
| [src/features/reviews/reviewLikes.ts](../../src/features/reviews/reviewLikes.ts) | 3 / 4 / 0 / 3 | 12, 19–21 |
| [src/features/reviews/reviews.ts](../../src/features/reviews/reviews.ts) | 31 / 26 / 4 / 26 | 23–27, 33–38, 40–42, 44–45, 47, 49, 59–61, 84–85, 92, 112–113, 119–124, 134–136, 146–148, 156–158 |
| [src/features/reviews/useCampusReviews.ts](../../src/features/reviews/useCampusReviews.ts) | 15 / 15 / 6 / 12 | 36, 39–45, 48–49, 51–52, 55–57 |
| [src/features/reviews/useReviewOverview.ts](../../src/features/reviews/useReviewOverview.ts) | 6 / 12 / 3 / 5 | 5–7, 9, 13–14 |
| [src/features/room-access/AcademicUnitPicker.tsx](../../src/features/room-access/AcademicUnitPicker.tsx) | 25 / 22 / 17 / 18 | 5–6, 11, 19, 22–26, 29–30, 35–36, 39, 44, 46–47, 58–61, 63–64, 67, 72–73, 76, 78–79 |
| [src/features/room-access/RoomAccessFields.tsx](../../src/features/room-access/RoomAccessFields.tsx) | 19 / 12 / 10 / 14 | 7, 11–13, 15–20, 22, 25–26, 30–31, 36, 43–44, 54 |
| [src/features/room-access/RoomAccessList.tsx](../../src/features/room-access/RoomAccessList.tsx) | 14 / 26 / 8 / 13 | 13, 22–26, 28–31, 34–35, 39, 43–44, 52, 57, 59, 64, 66, 70, 72–73, 76 |
| [src/features/room-access/WeeklyHours.tsx](../../src/features/room-access/WeeklyHours.tsx) | 21 / 23 / 11 / 12 | 24–27, 30–35, 43, 55, 104–105, 107, 109–110, 123, 126, 130, 136–138, 183, 195, 200, 211, 224, 226 |
| [src/features/room-access/roomAccess.ts](../../src/features/room-access/roomAccess.ts) | 7 / 11 / 1 / 5 | 11, 71–72, 75, 90, 96–99, 115–117 |
| [src/features/room-access/useBuildingAvailability.ts](../../src/features/room-access/useBuildingAvailability.ts) | 0 / 1 / 0 / 0 | 26 |
| [src/features/room-access/utils/weeklyHours.ts](../../src/features/room-access/utils/weeklyHours.ts) | 0 / 1 / 0 / 0 | 44 |
| [src/main.tsx](../../src/main.tsx) | 14 / 6 / 1 / 11 | 7–12, 15, 17, 20–22 |
| [src/shared/components/FeatureLoadError.tsx](../../src/shared/components/FeatureLoadError.tsx) | 4 / 3 / 2 / 3 | 1–2, 4, 7 |
| [src/shared/components/InfoIcons.tsx](../../src/shared/components/InfoIcons.tsx) | 1 / 0 / 1 / 1 | 19–20 |
| [src/shared/components/PostActionsMenu.tsx](../../src/shared/components/PostActionsMenu.tsx) | 0 / 2 / 0 / 0 | 26–27 |
| [src/shared/components/PostDialogs.tsx](../../src/shared/components/PostDialogs.tsx) | 8 / 4 / 5 / 6 | 9–10, 14–15, 19, 22–24, 44 |
| [src/shared/hooks/useMediaQuery.ts](../../src/shared/hooks/useMediaQuery.ts) | 1 / 0 / 1 / 1 | 15–16 |
| [src/shared/hooks/useMinuteClock.ts](../../src/shared/hooks/useMinuteClock.ts) | 1 / 1 / 0 / 0 | 10 |
| [src/shared/lib/database.types.ts](../../src/shared/lib/database.types.ts) | 1 / 0 / 0 / 1 | 635 |
| [src/shared/utils/lazyFeature.ts](../../src/shared/utils/lazyFeature.ts) | 2 / 4 / 2 / 1 | 5–7 |
| [src/shared/utils/nickname.ts](../../src/shared/utils/nickname.ts) | 0 / 1 / 0 / 0 | 17 |
| [supabase/functions/delete-account/handler.ts](../../supabase/functions/delete-account/handler.ts) | 20 / 17 / 0 / 9 | 42–43, 54, 60, 62, 65, 68–72, 74, 79, 85, 90, 93, 107–108, 112, 118, 121–124 |
| [supabase/functions/delete-account/index.ts](../../supabase/functions/delete-account/index.ts) | 6 / 0 / 2 / 5 | 6, 8–10, 12 |
| [supabase/functions/request-mail/handler.ts](../../supabase/functions/request-mail/handler.ts) | 4 / 6 / 0 / 0 | 22, 24, 30, 48, 50, 55 |
| [supabase/functions/request-mail/index.ts](../../supabase/functions/request-mail/index.ts) | 6 / 7 / 0 / 5 | 5–8, 12 |

## 実行結果

Node.js 25.1.0、テスト用の無効な接続先と公開キーで実行した。CI の Node.js は24。

| 検証 | 結果 |
| --- | --- |
| npm run lint | 成功。相対 import のファイル・機能循環なし |
| npm run typecheck | 成功。通常、Worker、Edge の3設定 |
| npm run test:coverage | 39ファイル219件成功。実装127ファイルの集計を確認 |
| npm test | Vitest 219件、DB 10件、Chromium・WebKit 74件、計303件成功 |
| npm run build | 成功。Worker と遅延読み込みする画面が別ファイルになった |
| 地図の取り外し | 一時コピーで map を外し、CampusScreen のみ調整。依存検査、型チェック、ビルド、残る features と shared の27ファイル165件が成功 |

PC 1280×800 とスマートフォン幅 393×852 のキャプチャで、建物一覧、マーカー、選択中の建物・教室パネルを確認。横向き・狭い画面の操作も自動検証した。背景タイルは外部通信を止めているため灰色。実機、実際の認証・メール配信、本番 DB、Deno 上の配信、GitHub Actions 上の実行は未確認。ローカルでは Node.js の localstorage-file 警告が出た。マイグレーションと RLS の変更、デプロイは行っていない。
