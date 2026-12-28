# 認証・アカウント設定の導入手順

ログイン、登録、利用者から見たアカウント管理は、機能仕様を参照してください。[アカウントの仕様](../specs/accounts.md)

ソース追加だけではリモートのDB・Auth・Edge Function・配信サイトは変わりません。検証用プロジェクトで確認し、承認された段階で以下を適用してください。管理用Secret Keyを `VITE_` 環境変数やソース、GitHubに保存しないでください。

## 1. DBの追加設定

既存の `20261105164718_add_nickname_profiles_and_authorship.sql` 適用済みのDBを前提とします。アカウント設定用SQLは、`main` にある `supabase/migrations/20261106190542_account_security_and_deletion_feat_auth_security.sql` に統一しています。以前のブランチにあった `20261106055819_account_security_and_deletion.sql` は同じ内容のため、二重適用を防ぐために削除しました。

対象DBの適用履歴を確認し、すでに適用済みなら再実行しないでください。未適用の環境では、現在のテーブル・外部キー・ポリシーとバックアップを確認し、承認された段階で適用してください。後続の `20261106191546_allow_account_deletion_service_review_image_lookup.sql` と `20261106191625_photo_storage_owner_select_for_delete_many_20261107.sql` も、アカウント削除時のレビュー画像の参照・Storage APIによる回収に必要です。

追加する内容：

- 公開APIに露出しない `account_private` スキーマに初回パスキー登録権・削除確認証のハッシュ・削除ジョブを保存。RLS有効、一般ユーザーのアクセスなし。
- 初回メール確認時だけ登録権を作り、プロフィール完成後に一度だけ消費。10分以内の新規登録の完了処理でのみ自動登録を試す。期限切れ・キャンセル後も設定から手動登録できる。
- `profiles.nickname` の既存の1〜20文字制約と本人UPDATEポリシーは変更しない。
- 削除開始後はDBのトリガーでプロフィール・レビュー・設備の書き込みとStorageへの追加を停止。未失効JWTについてもユーザーと `auth.sessions` の存在を確認する。
- `auth.users` 削除時のトリガーで、外部キーのない `room_reviews.user_id` を明示的に削除。`rooms` / `outlets` は残して `user_id` をNULLにする。
- 現在の外部キーにより、プロフィール、Authのパスキー・セッション、`room_photos` の本人行はCASCADE削除される。既存の設備の外部キーはSET NULLのまま維持。
- `review-images` の既存アップロード許可にRESTRICTIVEポリシーを追加し、本人・大学メール・プロフィール・有効セッションを要求する。既存の認証済みアップロード経路とファイル名は維持する。
- 特権RPCは `service_role` だけ実行可能。`is_active_account()` と `claim_initial_passkey_enrollment()` は本人の状態だけを扱い、`authenticated` に限定する。

このSQLだけで空のDB全体を構築するものではありません。ロールバックで削除済み写真やアカウントは復元できません。

## 2. Supabase Authのパスキー設定

Authentication → Passkeys で有効化します。[RP ID とオリジンの仕様](../reference/supabase-auth.md#パスキー)

- Relying Party Display Name：`琉CHARGE`
- Relying Party ID：本番ホストの `ryu-charge.vercel.app`（スキーム、ポート、パスは含めない）
- Relying Party Origins：`https://ryu-charge.vercel.app` など、実際に認証を提供するOriginを完全一致で登録

RP IDは登録済みパスキーが結び付く識別子です。後で変えると既存パスキーが使えなくなるため、独自ドメインへ移す予定がある場合は先に決定してください。プレビュー用のランダムなホスト名を本番のRPとして使わないでください。

ローカル確認には別の検証用Supabaseプロジェクトを使い、RP IDを `localhost`、Originを `http://localhost:5173` にします。本番ドメインのRPに無関係な `localhost` や `127.0.0.1` を混ぜることはできません。通常はHTTPSが必要で、loopbackのみHTTPが許可されます。[Turnstile の環境変数](development.md#環境変数)

`supabase-js 2.117.3` はAPIが既定で有効なのでSDKのExperimentalフラグは不要です。Supabase側が未設定・非対応でもメールOTPは残り、パスキー操作時にエラーを案内します。端末の秘密鍵・生体情報はアプリで取得しません。

### 新規登録のドメイン制限

Supabase Auth の Before User Created Hook に `public.enforce_ryukyu_email_signup(jsonb)` を指定します。`u-ryukyu.ac.jp` とそのサブドメインに属するメールアドレスを許可します。メール OTP とメール＋パスワードによる新規登録のどちらにも適用します。新規アカウントはメール確認が必要で、匿名ログインは無効です。

関数と実行権限はマイグレーションに含まれます。ローカルでは `supabase/config.toml` からフックを有効にします。ホスト環境では Authentication → Auth Hooks で Postgres の Before User Created Hook を確認してください。[フックの仕様と権限](../reference/supabase-auth.md#before-user-created-hook)

### 所属学部の必須化

[学部のマイグレーション](../../supabase/migrations/20261215064438_require_signup_faculty.sql) で上記のフックに学部の確認を追加します。新規登録時の `user.user_metadata.faculty_id` は学部一覧の最上位の ID に限ります。`supabase_auth_admin` には照合用に学部行の ID と親 ID の読み取りを許可します。既存アカウントの学部は推定・一括登録しません。

適用時は DB の履歴とフック設定を確認し、DB 適用後すぐに対応するアプリを配信してください。新しいアプリの公開投稿取得には新しい外部キーが必要で、DB 適用後は旧画面からの学部なしの新規登録が拒否されます。検証環境で新規登録、既存ユーザーの初回選択、未ログイン時の表示、他人のプロフィール更新の拒否を確認します。[登録テスト](../../supabase/tests/signup_hook.test.sql) · [プロフィール権限テスト](../../supabase/tests/profile_faculty.test.sql)

### メール認証コード

アプリのログイン・新規登録と、アカウント削除時の本人確認は8桁の認証コードを受け付けます。メールを送る環境では、Supabase の Email プロバイダーの OTP 桁数を8にし、Confirm sign up と Magic Link のメール本文に `{{ .Token }}` を表示します。[メール OTP とテンプレートの仕様](../reference/supabase-auth.md#メール-otp-と-turnstile)

[認証処理の多重実行防止](../../src/features/account/useAuthBusy.ts)は、送信中の表示が反映されるまでの連続操作も止めます。削除用 OTP は最初の送信だけを受け付け、完了前は設定を閉じません。再送信では残りの待ち時間を確認し、Turnstile が有効な場合は新しいトークンを使います。サーバー側の送信制限や本人確認も引き続き必要です。

ローカルでメールの受信からブラウザー入力まで確認する場合は、ローカル設定の既存の `[auth.email]` に `otp_length = 8` を指定し、コードを表示するテンプレートを準備します。リポジトリの `config.toml` は桁数とテンプレートに CLI の既定値を使っています。Auth Hook の許可・拒否は、ローカルの登録 API と SQL テストで確認できます。

### Turnstile

1. Cloudflare Turnstile で用途に合うウィジェットを作成し、ログイン画面を配信するホスト名を登録します。
2. Supabase Auth の CAPTCHA 設定で Turnstile を選び、Cloudflare の Secret Key を登録します。
3. Web アプリに公開用の Site Key を `VITE_TURNSTILE_SITE_KEY` として設定します。環境変数を反映した後に、登録・ログイン時のコード送信と再送信を確認します。[Turnstile のキーとトークン](../reference/supabase-auth.md#メール-otp-と-turnstile) · [開発用の環境変数](development.md#環境変数)

## 3. delete-account Edge Function

`supabase/functions/delete-account/index.ts` を、DBを適用した同じプロジェクトに配備します（関数名 `delete-account`）。Supabase CLIの `functions deploy --help` を確認し、対象プロジェクトを明示して配備してください。

必要な**サーバー側**環境変数：

| 変数 | 用途 |
|---|---|
| `SUPABASE_URL` | 同じプロジェクトのAPI URL |
| `SUPABASE_PUBLISHABLE_KEYS` | JSON の `default` にある公開キーを OTP 検証用の分離クライアントに使う |
| `SUPABASE_SECRET_KEYS` | JSON の `default` にあるサーバー専用キーを Storage・Auth ユーザー削除と特権 RPC に使う |
| `ACCOUNT_ALLOWED_ORIGINS` | 許可するオリジン。複数はカンマ区切り。本番 Supabase で未設定の場合は `https://ryu-charge.vercel.app` のみを許可する。他の環境では設定が必須 |

対象プロジェクトに既定の publishable キーと secret キーを用意し、Edge Function 実行環境が提供する `SUPABASE_*` を使います。キーの JSON や値はログに出力せず、secret キーは実行環境内で管理します。配備後は検証専用アカウントで、未ログイン時の拒否、本人のメール OTP の確認と削除、削除後のログアウトを確認します。[Edge Function のキー](../reference/supabase-auth.md#edge-function-の認証とキー)

`config.toml` の `verify_jwt = false` は新しい署名鍵への対応のためです。代わりに**すべての操作で**関数内の `admin.auth.getUser(AuthorizationのJWT)` が本人を検証します。公開キーや呼び出し本文の `userId` だけでは削除できません。認証を行うこの処理を削除しないでください。[採用理由と見直す条件](../decisions/0002-delete-account-jwt.md)

ローカル Supabase では、アプリと同じ8桁のコードを使用するよう `auth.email.otp_length` を設定しています。[ローカル Auth の設定](https://supabase.com/docs/guides/local-development/cli/config#authemailotp_length)

削除の流れ：

1. アプリが本人メールへOTP送信。Turnstileが設定済みなら新しいトークンが必須。ログイン用と削除用のコードは Supabase Auth の送信間隔を共有する。ログイン用コード送信直後は、削除画面のカウントダウンが終わってから送信する。削除用コードの再送信も60秒待つ。[メール OTP と Turnstile](../reference/supabase-auth.md#メール-otp-と-turnstile)
2. Edge Functionが、そのJWTの本人メールに対して8桁OTPを検証。検証専用の一時セッションはサーバー内で失効させ、ブラウザーのログイン保持設定を変更しない。
3. ランダムな確認証を発行し、DBにはSHA-256ハッシュだけ保存。本人のIDに結び付け、5分で失効する。ブラウザーではメモリ内だけに持つ。
4. チェックボックスと「削除する」の入力後、最終削除要求を送る。サーバーも確認文と確認証を必ず検証する。
5. 削除ジョブを記録して書き込みを停止し、Storageの削除対象を固定。レビュー画像URLのページングとStorageの所有者情報の両方を使い、投稿に結び付かなかった本人の写真や別バケットの所有オブジェクトも回収する。
6. Storage APIで写真を削除した後、`auth.admin.deleteUser(id, false)` でAuthユーザーを削除。DBトリガーと既存のFKにより関連データを同じトランザクションで削除・匿名化する。Storageメタデータを直接SQLで削除しない。
7. 成功後はブラウザーのセッションを除去し、ログアウト表示へ戻る。保存済みlocalStorage・sessionStorageはサインアウトAPI失敗時も消す。

## 4. 途中失敗・復旧

StorageとAuthは単一トランザクションにできません。写真の一部が削除された段階で失敗する場合があります。Storage削除が失敗した場合はAuth削除へ進まず、プロフィール・レビュー・Authユーザーと削除対象の一覧を残します。ユーザーはログイン状態を保ったまま同じ画面から再試行できます。5分を過ぎた確認証は、新しいOTPで本人確認し直します。

[削除処理](../../supabase/functions/delete-account/handler.ts) はレビュー一覧と削除対象ファイル一覧が配列であることを検証します。写真がない場合の正常な応答は空配列です。null やオブジェクトが返ると削除を中断し、503 を返します。削除準備が済んでいる場合はリースの解放を試みます。[異常応答のテスト](../../tests/unit/edgeStartup.test.mts)

並行実行は2分のリースで抑止し、異常終了時もリースは期限切れで再試行できます。削除開始後の新規投稿を防ぐトリガーは再試行まで有効です。管理者が単純に削除ジョブを消して投稿を再開させると、一部だけ削除された状態になるため、まずStorageの障害・権限・関数ログを調べ、削除を完了させてください。

本人所有と確定できるStorageオブジェクトは削除します。過去の所有者なし画像は、本人レビューだけに参照される同じプロジェクトの `review-images` オブジェクトに限定します。他ユーザーが所有・参照する画像や外部URLは巻き込まず保持します。由来が不明な過去の匿名・共有画像は管理者による確認が必要です。

削除成功後に通信が切れた場合は、画面が結果を確認できないことがあります。次の要求でセッション無効が分かったときは保存済みセッションを消しますが、未確認の削除結果を成功とは表示しません。他の端末の更新トークンはAuthユーザーとともに失効し、既発行JWTによる追加投稿もDBのアクティブ判定で拒否されます。

## 5. 検証

`npm test` は既存OTP・保持設定に加え、パスキーと設定画面、削除ハンドラーの認可・OTP・写真削除失敗・ページング・削除順序を検証します。SQLは開発専用依存のPGlite（隔離したPostgreSQLエンジン）で実行し、本人以外の更新拒否、初回権利の一度限りの消費、写真削除前のAuth削除拒否、再試行、レビュー・プロフィール・パスキー・セッションの削除と設備の維持を確認します。ホストDBや本番DBには接続しません。

実サービスの設定を変更せずに行うテストなので、Supabase Authとの実際のWebAuthn通信・実メール配送・Storage実体・実プロジェクトの権限の結合確認は別途必要です。PGliteでは実際の並列セッションやSupabase管理ロールの動作を再現していません。

### iOS Safariでの実機確認項目

- 本番と同じHTTPS/RP IDで、新規登録のOTP → プロフィール作成 → 事前案内なしの端末登録画面まで進む。
- 登録をキャンセル、または操作制限で開かない場合もログインしたままで、通常ログイン・再読込で再表示されない。
- ユーザー名 → 設定 → 「パスキーを登録」の直接タップで標準画面が開く。手動登録前には一覧の再取得など余分な通信を挟まない。
- パスキーログイン、保持設定、名前変更、一覧、削除、メールOTPへの切替が動く。
- 狭い画面・ソフトウェアキーボード表示中でもスクロールでき、操作ボタンや最終確認が隠れて操作不能にならない。

Safari では、OTP とプロフィールの非同期処理後に初回登録を開始できないことがあります。その場合はログイン状態を維持し、設定画面から登録します。生体認証は iOS の実機で確認します。[パスキーとユーザー操作](../reference/supabase-auth.md#パスキー)
