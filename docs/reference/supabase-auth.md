# Supabase Auth と Edge Functions

## Before User Created Hook

Supabase Auth は新規ユーザーの作成直前にこのフックを呼びます。Postgres 関数は `jsonb` のイベントを受け取り、メールアドレスは `user.email` から取得します。`{}` を返せば登録を進め、`error` に `http_code` と `message` を返せば拒否できます。呼び出しロール `supabase_auth_admin` に関数の実行とスキーマの利用権限を付与し、一般ロールの実行権限を外します。ホスト環境では Authentication → Auth Hooks で関数を指定して有効にします。[Before User Created Hook の仕様](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) · [Hook の権限](https://supabase.com/docs/guides/auth/auth-hooks) · [琉CHARGE の登録制限](../process/account-security.md#新規登録のドメイン制限)

## 登録時のユーザーメタデータ

メール OTP による登録で `signInWithOtp` の `options.data` に渡した初期値は、登録フックでは `event.user.user_metadata` から参照できます。ユーザー自身がメタデータを変更できるため、権限判定には使いません。琉CHARGE では学部の ID を登録フックと公開プロフィールの書き込み時にそれぞれ学部一覧と照合します。[メール OTP の API](https://supabase.com/docs/reference/javascript/auth-signinwithotp) · [登録フックの入力](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) · [ユーザーメタデータ](https://supabase.com/docs/guides/auth/users)

## メール OTP と Turnstile

メールでコードを入力させる場合は、Auth のメールテンプレートに `{{ .Token }}` を入れ、Auth 側の桁数と画面の入力条件を揃えます。ローカル CLI では `[auth.email]` の `otp_length` で桁数を指定できます。琉CHARGE は8桁を受け付けます。[メール OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [テンプレート変数](https://supabase.com/docs/guides/auth/auth-email-templates) · [CLI 設定](https://supabase.com/docs/guides/local-development/cli/config#authemailotp_length) · [琉CHARGE のメール認証](../process/account-security.md#メール認証コード)

Turnstile の Site Key はブラウザーがウィジェットを表示するための公開値です。Secret Key は Supabase Auth に設定します。ブラウザーはウィジェットから受け取ったトークンを認証リクエストに渡し、ユーザーが送信をやり直す場合は新しいトークンを使います。[Supabase の CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha) · [琉CHARGE の設定手順](../process/account-security.md#turnstile)

## パスキー

Dashboard の Authentication → Passkeys で有効化し、表示名、Relying Party ID（RP ID）、許可するオリジンを設定します。RP ID はドメイン名だけを指定し、許可オリジンにはスキームと必要に応じてポートも含めます。各オリジンのホスト名は RP ID と同じドメインか、そのサブドメインにします。既存パスキーは登録時の RP ID に結び付くため、変更後には再登録が必要です。ローカルのループバック以外では HTTPS が必要です。[Supabase のパスキー](https://supabase.com/docs/guides/auth/passkeys) · [琉CHARGE のパスキー設定](../process/account-security.md#2-supabase-authのパスキー設定)

Safari では、利用者のタップから時間が空いたり非同期処理を挟んだりすると、パスキーの登録・認証を開始できないことがあります。琉CHARGE では初回登録が完了しなかった場合に、ログイン状態を保ったまま設定画面から登録できます。[WebKit のユーザー操作の扱い](https://webkit.org/blog/11312/meet-face-id-and-touch-id-for-the-web/) · [iOS Safari での確認項目](../process/account-security.md#ios-safariでの実機確認項目)

## Edge Function の認証

ゲートウェイの `verify_jwt` を無効にした関数は、保護が必要な各操作で呼び出し元を関数内で検証します。公開キーはクライアントを識別する値で、ユーザーの本人確認には Auth が発行した JWT を使います。琉CHARGE の `delete-account` は受け取った JWT を `auth.getUser(token)` で検証し、その利用者を処理対象にします。管理権限を持つキーは関数の実行環境で扱います。[Supabase Edge Functions の認証](https://supabase.com/docs/guides/functions/auth) · [琉CHARGE の採用理由](../decisions/0002-delete-account-jwt.md)

## Edge Function の認証とキー

Supabase は `SUPABASE_PUBLISHABLE_KEYS` と `SUPABASE_SECRET_KEYS` を、キー名を持つ JSON として関数の実行環境に渡します。`delete-account` はどちらも `default` を使います。publishable キーで作ったクライアントでメール OTP を検証し、secret キーで作ったクライアントで管理 API・Storage・特権 RPC を操作します。secret キーには RLS をバイパスする権限があります。

呼び出し元の本人確認は、リクエストの `Authorization` に届いたユーザーの JWT を `auth.getUser(token)` で検証して行います。管理操作には検証で得た本人の ID を使います。[Supabase の環境変数](https://supabase.com/docs/guides/functions/secrets#default-environment-variables) · [アカウント削除の運用](../process/account-security.md#3-delete-account-edge-function)

## 変更リクエストのメール通知

[Supabase の定期実行](https://supabase.com/docs/guides/functions/schedule-functions) の pg_cron と pg_net を使い、接続先と専用の共有鍵は Vault から取得します。[Edge Functions のメール送信例](https://supabase.com/docs/guides/functions/examples/send-emails) と同じく Resend を利用します。[Resend の冪等性キー](https://resend.com/docs/dashboard/emails/idempotency-keys) は24時間有効です。同一送信ジョブの再試行では同じ Idempotency-Key を指定します。24時間経過後の手動再送は重複する可能性があります。[設定手順](../specs/change-requests.md#メールの配備)
