# TestCraft Studio — Team Setup & Configuration Guide

**TestCraft Studio** is a local-first Testcase Management & QA Regression Studio built with React, TypeScript, Tailwind CSS, Vite, and Node.js (Express). All data—projects, test suites, test cases, milestones, regression runs, execution history, knowledge base docs, and masked integration settings—is stored locally in `data/studio.json` with **no external database required**.

---

## 1. Prerequisites (Install on Every Team Member's Laptop)

| Requirement | Minimum / Tested Version | Why It Is Needed |
|---|---|---|
| **Node.js (includes `npm`)** | **Node.js v20+ LTS** (tested on **v24.16.0** / npm **11.13.0**) | Node.js is the JavaScript runtime that executes the local Express backend server (`server/index.js`) and builds/serves the React frontend. `npm` (Node Package Manager) is bundled with Node.js and downloads the app's required libraries. |
| **Git** | Any recent version | Optional — only needed if your team downloads the code from a Git repository (GitHub/GitLab/Bitbucket) instead of copying the folder. |
| **Modern Web Browser** | Chrome, Edge, Firefox, or Safari | Used to open and interact with the TestCraft Studio web UI (`http://localhost:5173`). |

> **No other programming languages or databases are needed.** Python, Java, Docker, PostgreSQL, or MongoDB are **not** required.

### Installing & Verifying Node.js
- **Windows (via `winget`)**:
  ```powershell
  winget install OpenJS.NodeJS.LTS
  ```
  - **What this does**: Uses Windows Package Manager (`winget`) to automatically download and install the Long-Term Support (LTS) version of Node.js and `npm`.
  - *(Alternative: Download the `.msi` installer from [nodejs.org](https://nodejs.org/) and click Next → Finish.)*

- **macOS (via Homebrew)**:
  ```bash
  brew install node
  ```
  - **What this does**: Uses Homebrew (`brew`) to install the latest Node.js runtime and `npm` on macOS.

- **Verify installation** (open a **new** terminal window after installing):
  ```bash
  node -v
  npm -v
  ```
  - **What these do**:
    - `node -v`: Prints the installed Node.js version (e.g. `v24.16.0`) to confirm Node.js is available in your terminal.
    - `npm -v`: Prints the installed `npm` version (e.g. `11.13.0`) to confirm the package manager works.
  - *(Windows PowerShell note: If `npm -v` fails with a security/execution-policy error, run `npm.cmd -v` and `npx.cmd -v` instead—`.cmd` bypasses PowerShell's `.ps1` script restriction.)*

---

## 2. First-Time Installation & Startup

### Step 1: Download / Open the Project Folder
```bash
git clone <your-repo-url>
cd testmanagementApp
```
- **What these do**:
  - `git clone <your-repo-url>`: Downloads a local copy of the project source code onto your laptop. *(Skip this if someone shared the folder with you directly.)*
  - `cd testmanagementApp`: Changes your terminal's working directory into the project folder so subsequent commands run inside the app.

### Step 2: Install Project Dependencies
- **macOS / Linux / Git Bash / Windows CMD**:
  ```bash
  npm install
  ```
- **Windows PowerShell**:
  ```powershell
  npm.cmd install
  ```
- **What this does & why you run it**: Reads `package.json` and downloads all required third-party libraries (React, Express, Vite, Tailwind CSS, Lucide icons, SheetJS `xlsx`, `jspdf`) into a local `node_modules/` folder. You only need to run this **once** on first setup (or again if `package.json` is updated).

### Step 3: Start the Application (Development Mode)
- **macOS / Linux / Git Bash / Windows CMD**:
  ```bash
  npm run dev
  ```
- **Windows PowerShell**:
  ```powershell
  npm.cmd run dev
  ```
- **What this does & why you run it**: Runs `"dev": "node server/index.js"` from `package.json`. This starts a single Node.js process that:
  1. Launches the **Express REST API** (`/api/*`) for saving projects, suites, test cases, milestones, history, Jira sync, and AI generation.
  2. Launches **Vite** to serve the React UI with live hot-reload.
  3. Creates `data/studio.json` automatically with starter sample data if it does not exist yet.

When you see:
```text
TestCraft Studio running at http://localhost:5173
```
Open **http://localhost:5173** in your browser. Keep this terminal window open while using the app (press `Ctrl + C` in the terminal when you want to stop the server).

---

## 3. Running in Production Mode (Optional — Faster Bundled Startup)

If you want to compile the frontend into static optimized files and serve them without Vite's dev watcher:

- **Windows PowerShell**:
  ```powershell
  npm.cmd run build
  $env:NODE_ENV="production"; node server/index.js
  ```
- **macOS / Linux**:
  ```bash
  npm run build
  npm start
  ```
- **What these do & why you run them**:
  - `npm run build` (runs `vite build`): Compiles TypeScript and bundles the React UI + CSS into optimized static files inside the `dist/` folder.
  - `NODE_ENV=production` + `node server/index.js` (or `npm start`): Starts the Express server in production mode, serving the pre-built `dist/` folder and `/api/*` endpoints on **http://localhost:3000** (or a custom port if you set `PORT=8080`).

### Optional: Type-Checking Command (For Developers)
```bash
npx tsc --noEmit
```
*(On Windows PowerShell: `npx.cmd tsc --noEmit`)*
- **What this does**: Runs the TypeScript compiler (`tsc`) across `src/` without outputting files (`--noEmit`) to verify there are zero type errors after code changes.

---

## 4. Configuring Jira Integration (Per-Project, UI-Configurable)

Each project in TestCraft Studio can connect to its own Jira Cloud or Jira Server / Data Center project with its own API token.

1. Select your project from the **Project** dropdown in the left sidebar.
2. Open the **Jira User Stories** tab.
3. Click **Jira Settings** in the top-right header.
4. Fill in:
   - **Jira Base URL**: e.g. `https://your-company.atlassian.net`
   - **Jira Account Email**: Your Atlassian login email
   - **Jira Project Key**: e.g. `ECOM`
   - **Jira API Token**: Generate one at [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens)
5. Click **Test Connection** to verify credentials against Jira, then **Save Settings**.
6. Click **Sync from Jira** to pull User Stories (`issuetype = Story`) into the project.

---

## 5. Configuring AI Test Case Generation (Gemini, Claude, GitHub Copilot)

All AI API keys are **configured in the UI** (never hardcoded in source code) and stored locally in `data/studio.json`.

1. Open the **Jira User Stories** tab and click **AI Integrations**.
2. Choose your **Default AI Provider** and enter an API key for one or more providers:
   - **Google Gemini**: Get an API key from [Google AI Studio](https://aistudio.google.com/apikey).
   - **Anthropic Claude**: Get an API key from [Anthropic Console](https://console.anthropic.com/).
   - **GitHub Copilot (GitHub Models)**: Create a GitHub Personal Access Token with `models:read` permission in GitHub Settings → Developer settings.
3. Click **Fetch Models** next to a provider to query its live API and populate the **Model** dropdown automatically.
4. Click **Save AI Integrations**.

### Using Project Context for Higher-Accuracy AI Generation
1. Open the **Knowledge Base** tab in the left sidebar and document your project's **Feature Specs**, **Business Rules**, **Architecture**, or **Known Constraints**.
2. Go to **Jira User Stories** and click **AI Generate** on any story.
3. Select the **Project Knowledge Base Context** docs and **Existing Project Suites Context** you want the AI to reference, then click **Generate Test Cases**.

---

## 6. Excel Import / Export & PDF Export

- **Import from Excel**:
  1. Go to **Suites & Test Cases** → **Import Excel**.
  2. Click **Download Template (.xlsx)** to download `TestCraft_Import_Template.xlsx` (includes `TestCases` and `FormatGuide` sheets).
  3. Fill in your rows (`Steps` use `1. Action => Expected Result`, one per line) and upload `.xlsx`, `.xls`, or `.csv`.
- **Export Selected Test Cases**:
  1. Check one or more test cases in **Suites & Test Cases**.
  2. Click **Export Excel (N)** or **Export PDF (N)**.

---

## 7. Data Storage, Backup & Reset

- **Where data is saved**: `data/studio.json` (created automatically on first run with sample demo projects).
- **Git safety**: `.gitignore` excludes `data/`, `node_modules/`, and `dist/` so local API keys and test data are never committed.
- **Backup / Share**: Copy `data/studio.json` to back up your workspace (remove any API tokens before sharing externally).
- **Reset to Demo Data**: Click **Reset Demo Workspace** at the bottom of the left sidebar.

---

## 8. Troubleshooting

| Issue | Command / Fix & Why It Works |
|---|---|
| `npm : AuthorizationManager check failed` on Windows PowerShell | Use `npm.cmd` and `npx.cmd` instead of `npm` / `npx` (runs the Windows batch wrapper instead of the restricted `.ps1` script), **or** allow local scripts once in PowerShell with:<br>`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` *(allows signed/local scripts for your Windows user only)*. |
| Port `5173` or `3000` is already in use | Stop the other app using that port, **or** start TestCraft Studio on a different port:<br>**PowerShell**: `$env:PORT=4000; node server/index.js`<br>**macOS/Linux**: `PORT=4000 npm run dev`<br>*(Sets the `PORT` environment variable so Express listens on port `4000` instead of the default.)* |
| `Test Connection` or `Sync from Jira` fails | Verify the Jira Base URL has no trailing path (use `https://company.atlassian.net`), your email matches your Atlassian account, and the API token is valid. |
| `Fetch Models` returns an error | Ensure your Gemini / Claude / GitHub token is pasted without extra spaces and has model-listing permissions. |
