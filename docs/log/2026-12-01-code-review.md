# 2026-12-01 コードレビュー

enPiT の外部講師レビュー。書面レビューの対象は `main` の `b763794` です。React＋Vite の継続、DB の再構築、認証・制約の明文化、CI、Docs as Code が主な論点でした。[Issue の書面レビューと口頭レビューの記録](#レビュー資料)

統合記録の 8.1 で紹介された Docs as Code に沿い、仕様、インターフェース、設計判断、運用手順をリポジトリで参照できるようにしました。[ドキュメント索引](../index.md)

各指摘に対する変更と、12月8日時点のコード・本番検証の結果をまとめています。[レビュー対応まとめ](2026-12-08-code-review-response.md)

## 2026-12-02 の確認

- 本番で `building_reviews` が存在しないこと、大学メールの Auth Hook が有効であること、教室・投稿者の複合一意制約があることを確認しました。
- ローカルで DB の再構築、写真の保存・回収、大学メール登録、同時投稿時のレビュー重複拒否を確認しました。
- Ubuntu 24.04 のローカルコンテナで CI のコマンドを実行し、テスト198件が通過しました。この時点の GitHub 上の初回実行と本番の履歴照合は進捗表に記録しています。[コードレビュー対応 Todo](../internal/review-todo.md)

## レビュー資料

Issue #21 に書面の指摘と優先順位、Google Docs に書面・口頭レビューの統合記録があります。現在の進捗はレビュー対応 Todo に記録します。[Issue #21](https://github.com/tamasyun/ryu-charge/issues/21) · [統合記録](https://docs.google.com/document/d/1pv2wTnX5KPaVopRAoHPgZSxQqH42ddpwvToohz4z_Ag/edit?tab=t.0) · [レビュー対応 Todo](../internal/review-todo.md)
