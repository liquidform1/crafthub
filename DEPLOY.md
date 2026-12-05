# Deploying CraftHub to Render

This project includes a `render.yaml` Blueprint. Render builds it with the included `Dockerfile` and runs one web service. That service hosts the game, with singleplayer, and a proxy for joining Java servers.

## 1. Put the project on GitHub

Render deploys from a Git repository.

**Recommended: GitHub Desktop** (https://desktop.github.com). The project has about 650 files, which is more than GitHub's web uploader handles well.
1. In GitHub Desktop, choose **File > Add local repository** and pick this folder (the one holding `package.json`, `Dockerfile` and `render.yaml`).
2. When it says the folder is not a repository, click **create a repository**, then **Create repository**.
3. Click **Publish repository**. You can keep it private, because Render can deploy private repos.

**Web upload alternative:** create an empty repo at https://github.com/new, click **uploading an existing file**, and drag in the folder's contents in a few batches. Drag the contents, not the folder itself: `package.json` must be at the top level. Hidden files that start with a dot (`.npmrc`, `.dockerignore`) are needed, so turn on View > Show > Hidden items in File Explorer first.

## 2. Create the service on Render

1. Sign in at https://dashboard.render.com and connect your GitHub account when asked.
2. Click **New +** > **Blueprint**.
3. Pick your repository. Render reads `render.yaml` and shows a web service named **crafthub**.
4. Click **Apply** / **Deploy Blueprint**.

The first build takes 10–20 minutes because it installs a lot of packages and bundles the game. When the log shows `Proxy server listening on port 8080`, open the `https://crafthub-xxxx.onrender.com` URL at the top of the service page.

### Without the Blueprint (manual setup)
**New +** > **Web Service** > choose the repository, then set:

| Setting | Value |
|---|---|
| Language | Docker |
| Dockerfile Path | `./Dockerfile` |
| Environment variable | `PORT` = `8080` |
| Health Check Path | `/config.json` |

## 3. Customize (optional)

`config.json` controls the main menu text and the server list:
- `splashText`: the yellow text next to the logo
- `rightSideText`: the bottom-right label
- `promoteServers`: the servers suggested in the server list. Put your own server first, for example `{ "ip": "play.your-server.com", "name": "CraftHub" }`
- `defaultUsername`: `{0-9999}` becomes a random number

Commit a change on GitHub and Render rebuilds automatically.

## Things to know

- **Singleplayer runs entirely in the player's browser.** Worlds are saved in the browser, and the Render server does no work for them.
- **Joining servers goes through your Render service,** which acts as the proxy. Bandwidth grows with the number of players.
- **The free plan sleeps** after 15 minutes without visitors. The next visit takes about a minute to wake it. The Starter plan stays on.
- **If the build fails with "heap out of memory" or "Killed",** switch the instance type to **Starter** (Settings > Instance Type) and click **Manual Deploy > Clear build cache & deploy**.
