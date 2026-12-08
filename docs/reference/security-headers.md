# 配信時のセキュリティヘッダー

Vercel で `X-Content-Type-Options: nosniff` と `Referrer-Policy: strict-origin-when-cross-origin` を返します。ブラウザーの MIME 型の推測を抑え、HTTPS の異なるサイトへのリクエストでは参照元のオリジンを送ります。地図タイルのリクエストに Referer を送るため、OpenStreetMap には `no-referrer` を使いません。[Vercel の設定](../../vercel.json) · [OpenStreetMap タイル利用規約](https://operations.osmfoundation.org/policies/tiles/)

アプリの HTML（`/`、`/index.html`）には `Content-Security-Policy` を配信します。ポリシーに違反する読み込みや通信を制限し、DevTools の Console に表示します。読み込み先の設定を変更するときは、プレビューで `Content-Security-Policy-Report-Only` を使うと、通信を続けながら違反報告を確認できます。[CSP の仕様](https://www.w3.org/TR/CSP3/)

| 用途 | 許可する主な通信・読み込み |
| --- | --- |
| 地図 | OpenStreetMap のタイル画像 |
| データ・写真 | 琉CHARGE の Supabase オリジン。端末上の写真プレビューは `blob:`、デモの写真は `data:` |
| 認証 | Supabase API、Cloudflare Turnstile のスクリプトと iframe |
| 画像処理 | 同一オリジンの worker と WebAssembly |
| スタイル | 同一オリジンの CSS と Leaflet などが使うインラインスタイル |

## プレビューでの確認

1. DevTools の Network で HTML のレスポンスを開き、CSP、`Cache-Control: no-cache`、`X-Content-Type-Options`、`Referrer-Policy` を確認します。CSP は配信に使うモードのヘッダー名で確認します。
2. 建物と教室を開き、地図タイル、教室写真・レビュー写真のサムネイルと全画面表示を確認します。デモで端末上の写真選択・プレビューも確認します。
3. 検証アカウントで Turnstile、メール OTP、パスキーを確認します。Console の CSP メッセージは、どの操作でどのディレクティブとオリジンが報告されたかを記録します。
4. ブラウザー拡張の影響を除くため、同じ手順を拡張なしで確認します。Report-Only で調整した場合は、強制モードに戻してから同じ確認を行います。[Turnstile の CSP 設定](https://developers.cloudflare.com/turnstile/reference/content-security-policy/)
