# ADR 0002 アカウント削除の JWT を関数内で検証する

状態は採用中。記録日 2026-12-02。

## 判断

`delete-account` のゲートウェイ設定は `verify_jwt = false` とし、関数内で `admin.auth.getUser(token)` を呼んで Supabase Auth に JWT とユーザーの状態を確認します。実際の削除には、本人あての新しいメール OTP と、短時間だけ有効な一度きりの確認証も必要です。[Supabase の設定](../../supabase/config.toml) · [削除ハンドラー](../../supabase/functions/delete-account/handler.js)

## 理由

新しい JWT 署名鍵との互換性を確保しながら、関数内で JWT による本人確認を行うためです。匿名アカウントやメール未確認アカウントは拒否し、検証が済んだ利用者の ID を使って Storage の回収と Auth ユーザーの削除を実行します。[認証・アカウント設定の手順](../process/account-security.md)

## 見直す条件

Supabase のゲートウェイ検証を使う公式パターンが対象環境の署名鍵で動くことを、隔離した環境で確認できた時点で見直します。無効・期限切れ・別プロジェクトの JWT が拒否され、本人確認と削除時の再認証が機能することを確認します。[Edge Function の認証仕様](../reference/supabase-auth.md#edge-function-の認証) · [削除ハンドラーのテスト](../../tests/unit/deleteAccountHandler.test.mjs)
