# Deploying CraftHub to Render

This project includes a `render.yaml` Blueprint. Render reads it to build and run the site.

## 1. Put the project on GitHub

Render deploys from a Git repository, so the code has to be on GitHub (or GitLab/Bitbucket) first.

**Without installing anything (web upload):**
1. Go to https://github.com/new, name the repository (for example `crafthub-web-client`), and click **Create repository**.
2. On the empty repository page, click **uploading an existing file**.
3. Open the `crafthub-web-client` folder (the one holding `package.json` and `render.yaml`), select **everything inside it** and drag it onto the page.
   - Drag the folder's contents, not the folder itself. `package.json` must end up at the top level of the repository.
   - Windows hides files that start with a dot (`.gitignore`, `.npmrc`). They are optional, but `.npmrc` is nice to have. Show hidden files in File Explorer (View > Show > Hidden items) to include them.
4. Click **Commit changes**.

**Or with GitHub Desktop:** File > Add local repository > choose the folder > create a repository > Publish repository.

## 2. Create the service on Render

1. Sign in at https://dashboard.render.com and connect your GitHub account when asked.
2. Click **New +** > **Blueprint**.
3. Pick your `crafthub-web-client` repository. Render finds `render.yaml` and shows a web service named **crafthub**.
4. Click **Apply** / **Deploy Blueprint**.

The first build takes several minutes: it installs packages and runs webpack. When the log shows `Server listening on port ...`, open the `https://crafthub-xxxx.onrender.com` URL at the top of the service page.

### Without the Blueprint (manual setup)
**New +** > **Web Service** > choose the repository, then set:

| Setting | Value |
|---|---|
| Runtime / Language | Node |
| Build Command | `npm run render-build` |
| Start Command | `npm run prod-start` |
| Environment variable | `NODE_VERSION` = `22` |
| Environment variable | `NODE_OPTIONS` = `--max-old-space-size=4096` |

## 3. Point it at your Minecraft server (optional)

`config.json` sets the server address that appears in the "Join a Server" screen by default:

```json
{
  "defaultHost": "play.your-crafthub-server.com",
  "defaultHostPort": 25565,
  "defaultProxy": "",
  "defaultProxyPort": 0,
  "defaultVersion": "1.18.2"
}
```

Edit it on GitHub (open the file, click the pencil icon, commit). Render redeploys by itself after each commit.

The site also proxies Minecraft connections, so leave **Proxy** blank in the join screen and it uses the Render server.

## Things to know

- **Free plan sleeps.** After 15 minutes without visitors the service stops. The next visit takes about a minute to wake it. The Starter plan stays on.
- **Out of memory during the build:** if the build log ends with `JavaScript heap out of memory` or `Killed`, change the instance type to **Starter** (Settings > Instance Type) and redeploy.
- **Players are proxied through Render.** Each player's game traffic passes through your Render service, so bandwidth use grows with player count.
- **Supported versions** depend on mineflayer. 1.18.2 is a safe default.
