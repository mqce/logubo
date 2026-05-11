# logubo

複数のサイトに複数のGoogleアカウントでログインして、特定のAPIをコールする自動巡回CLIです。

## セットアップ

```bash
npm install
npm run build
```

設定ファイルは `config/sites.jsonc` です。JSONC 形式なので `//` コメントを記述できます。
公開用リポジトリには実際のアカウント情報を含めないため、サンプルからローカル用の設定を作成してください。

```bash
copy config\sites.example.jsonc config\sites.jsonc
```

`config/sites.jsonc` には実際のメールアドレスや巡回先を記載します。このファイルは `.gitignore` で除外されています。

初回またはセッションを作り直したい場合は、ブラウザで手動ログインして保存します。
Googleログインで弾かれにくくするため、Playwright同梱Chromiumではなく通常のChromeの専用プロファイルを使います。

```bash
npm run auth:setup
```

## 巡回実行

```bash
npm run run
```

サイトやアカウントを絞り込む場合:

```bash
npm run run -- --site SiteID
npm run run -- --account user@example.com
```

保存済みプロファイルは `.logubo/profiles/` に作成されます。認証情報を含むためGit管理対象外です。

## 公開前の確認

GitHubで公開する前に、`config/sites.jsonc`、`.logubo/`、`.history/`、`.env` などのローカルファイルが含まれていないことを確認してください。
このプロジェクトは認証済みブラウザプロファイルを扱うため、`.logubo/` を共有・添付しないでください。

巡回時もブラウザ画面を表示したい場合:

```bash
$env:LOGUBO_HEADLESS="false"; npm run run
```

Chrome以外のチャンネルを使いたい場合:

```bash
$env:LOGUBO_BROWSER_CHANNEL="msedge"; npm run auth:setup
```
