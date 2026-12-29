# 中継サーバー（Cloudflare Worker）

LLM7.io のキーなし利用が上限エラーになったため、先生の Cloudflare 無料アカウントで
Workers AI の gpt-oss-20b を呼ぶ中継です。APIキーは不要で、生徒側はサインインなしで使えます。

- 無料枠: Workers AI 10,000 Neurons/日（00:00 UTC = 日本時間 09:00 リセット）
- 短い会話なら gpt-oss-20b で1日およそ700回前後が目安
- 無料プランでは枠を超えるとエラーになるだけで、課金は発生しない
- 会話文は Cloudflare のサーバーへ送信される

## 配置手順（先生の作業はアカウント作成のみ）

1. https://dash.cloudflare.com/sign-up で無料アカウントを作成する
2. 以降（Worker作成、コード貼り付け、AIバインディング追加、デプロイ）は Muse がブラウザで操作する
3. デプロイ後に発行される `https://<名前>.<サブドメイン>.workers.dev` をチャットページへ接続する
