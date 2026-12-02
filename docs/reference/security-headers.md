# 配信時のセキュリティヘッダー

Vercel で `X-Content-Type-Options: nosniff` と `Referrer-Policy: strict-origin-when-cross-origin` を返します。ブラウザーの MIME 型の推測を抑え、HTTPS の異なるサイトへのリクエストでは参照元のオリジンを送ります。地図タイルのリクエストに Referer を送るため、OpenStreetMap には `no-referrer` を使いません。[Vercel の設定](../../vercel.json) · [OpenStreetMap タイル利用規約](https://operations.osmfoundation.org/policies/tiles/)

アプリの HTML（`/`、`/index.html`）には最初に `Content-Security-Policy-Report-Only` を配信します。ポリシー違反は DevTools の Console に表示され、アプリの読み込みや通信は継続します。違反の送信先は未設定です。[CSP の仕様](https://www.w3.org/TR/CSP3/)

| 用途 | 許可する主な通信・読み込み |
| --- | --- |
| 地図 | OpenStreetMap のタイル画像 |
| データ・写真 | 琉CHARGE の Supabase オリジン。端末上の写真プレビューは `blob:`、デモの写真は `data:` |
| 認証 | Supabase API、Cloudflare Turnstile のスクリプトと iframe |
| 画像処理 | 同一オリジンの worker と WebAssembly |
| スタイル | 同一オリジンの CSS と Leaflet などが使うインラインスタイル |

## プレビューでの確認

1. DevTools の Network で HTML のレスポンスを開き、Report-Only ヘッダー、`Cache-Control: no-cache` と2種類のセキュリティヘッダーを確認します。
2. 建物と教室を開き、地図タイル、教室写真・レビュー写真のサムネイルと全画面表示を確認します。デモで端末上の写真選択・プレビューも確認します。
3. 検証アカウントで Turnstile、メール OTP、パスキーを確認します。Console の CSP メッセージは、どの操作でどのディレクティブとオリジンが報告されたかを記録します。
4. ブラウザー拡張の影響を除くため、同じ手順を拡張なしで確認します。本番の通信先に必要なものを確かめてから、強制する CSP への切り替えを判断します。[Turnstile の CSP 設定](https://developers.cloudflare.com/turnstile/reference/content-security-policy/)
