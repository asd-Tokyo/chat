# chat

オープンソースの小型LLMをブラウザ内で動かし、AIとチャットできる静的Webページです。

公開ページ: https://asd-tokyo.github.io/chat/

## 特徴

- APIキー不要
- 会話は端末内のブラウザで処理され、AIサーバーへ送信されません
- 初回だけモデルを取得し、ブラウザに保存して再利用します
- CPU推論を初期設定とし、対応ブラウザではWebGPUも選択できます
- 回答はストリーミング表示されます

## モデル

| モデル | 用途 | 取得容量の目安 | ライセンス |
| --- | --- | ---: | --- |
| Qwen2.5 0.5B Instruct | 日本語・英語の標準モデル | 約398MB | Apache-2.0 |
| SmolLM2 135M Instruct | 最軽量・英語中心 | 約105MB | Apache-2.0 |
| Qwen2.5 1.5B Instruct | 高性能端末向け | 約986MB | Apache-2.0 |

モデル本体はこのリポジトリには含まれていません。利用者が開始操作をしたときに、Hugging Face上のGGUF量子化版を取得します。

- [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct)
- [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct)
- [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)

推論エンジンには、llama.cppをブラウザで動かす [wllama](https://github.com/ngxson/wllama)（MIT License）を使っています。

## ローカルで開く

HTTPSまたはlocalhostが必要です。リポジトリのフォルダで次を実行し、表示されたURLを開いてください。

```bash
python3 -m http.server 8000
```

その後、ブラウザで `http://localhost:8000/` を開きます。

## 注意

小型モデルの回答には、誤りや不自然な表現が含まれることがあります。重要な判断には使わず、内容を確認してください。

モデル取得時には通信量が発生します。学校など複数端末で使う場合は、全端末が同時にダウンロードしないよう注意してください。
