# 変更リクエスト

## 利用者の操作

大学メールでログインし、プロフィールを設定した利用者は「アカウント設定 → 変更リクエスト」で建物、教室、コンセント、その他を選べます。建物・教室・コンセントの「⋯」からは対象を指定して開けます。デモでは利用できません。アカウント変更とレビュー通報は対象外です。

- 自分の教室は登録から168時間以内、自分のコンセントは期限なしで従来の直接操作を使います。利用条件・コンセント・レビュー・写真がある教室は削除申請に切り替わります。直接変更できない所属建物や設備の種類などは申請できます。
- 申請理由は必須です。既存の画像処理で位置情報などを除去した写真を1枚、変換後1 MiBまで添付できます。内容を確認して送信します。通知の大量送信を抑えるため、1人あたり直近1時間に10件まで受け付けます。
- 「リクエスト履歴」で自分の申請と管理者の返信を確認できます。本人が取り消せるのは未対応の間だけです。取り消し後も履歴に残ります。アカウント削除時は本人の申請・写真・送信待ち通知を削除します。

## 管理者の操作

「アカウント設定 → 管理者メニュー」で未対応・対応中を確認し、対応済み・却下・取消は「対応履歴」で確認します。対応開始を省略して確定することもできます。返信は申請者に表示され、却下には理由が必要です。

| 申請 | 管理者の操作 |
| --- | --- |
| 建物名、教室名、コンセント位置・AC口数 | 「承認して反映」で対象列と申請状態を同時に更新。申請時の値から変わっていたら中止 |
| 建物追加・位置、教室の階数・所属建物・位置、コンセントの種類、削除、その他 | 「対応を開始」後、対象IDと関連投稿を確認。権限を持つ運営担当者が別途データを変更し、結果の確認後に「手動対応を完了」 |

手動対応の完了ボタンは申請の状態だけを変更します。建物削除には教室への連鎖削除があるため、関連データと移行先を先に確認してください。管理者に対しても既存の通常編集・削除権限は変わりません。

## 管理者の登録と解除

[マイグレーション運用](../process/database-migrations.md) に従って [変更申請用SQL](../../supabase/migrations/20261222062014_change_requests.sql) を適用後、Supabase Dashboard の Authentication → Users で通常登録済みの担当者の UID を確認します。Table Editor の public.admins に user_id を1人1行登録します。created_at は自動設定です。解除はその行のみ削除します。管理者の種類は1つです。権限はリクエストごとに判定し、画面は設定を開き直して確認します。

## メールの配備

1. 管理者を登録します。申請時点の各管理者に新着通知を作成し、対応済み・却下時には本人に結果通知を作成します。管理者が0人の場合でも申請は保存され、後から管理画面で確認できます。遡って新着通知は作成しません。
2. Resend の送信元ドメインを認証します。Edge Function Secrets に `RESEND_API_KEY`、認証済み送信者 `REQUEST_MAIL_FROM`、公開アプリの HTTPS URL `REQUEST_APP_URL`、ランダムな共有鍵 `REQUEST_CRON_SECRET`（32バイト以上の乱数を16進表記）を設定します。ブラウザーの環境変数には置きません。
3. 対象プロジェクトを確認して `supabase functions deploy request-mail` を実行します。関数は標準の JWT 確認を無効にし、専用の共有鍵を検証します。サービス用の鍵は実行環境の `SUPABASE_SECRET_KEYS.default` から取得します。削除関数と[同じ方法](../../supabase/functions/_shared/defaultKey.ts)で JSON と鍵の種別を検証します。設定が不正な場合は内容をエラーに含めずに起動を中止します。
4. Supabase Vault に `request_mail_url`（対象プロジェクトの HTTPS URL に `/functions/v1/request-mail` を付けたもの）と `request_mail_secret`（上記共有鍵と同一の値）を保存します。Cron と pg_net を有効化し、SQL Editor で以下を登録します。環境別の定期送信設定はスキーマ適用と分離しています。

```sql
select cron.schedule('request-mail', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'request_mail_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-request-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'request_mail_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 60000
  );
$job$);
```

5. 管理者・一般利用者のテスト用アカウントで新着、承認、却下、メールからのログイン後の詳細表示を確認します。停止は `select cron.unschedule('request-mail');` です。

宛先は送信時に Auth から取得した確認済みの大学メールです。申請理由・写真・返信はメールに含めません。送信前に処理が完了した新着通知や取消分は破棄します。1回最大5通、失敗時は2分から最大60分の間隔で計12回まで試行します。管理者を解除した後はその人への新着通知を取得しません。送信待ちは `account_private.request_mail` に残ります。障害時は関数の応答コードと試行回数を確認し、原因を解消してから対象の行のみ attempts を0、available_at を現在時刻に戻します。再送前に配信状況を確認してください。[外部仕様](../reference/supabase-auth.md#変更リクエストのメール通知)
