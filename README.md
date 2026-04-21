# La Liga Manager — Fantasy Baseball

A Next.js web app that connects to the Yahoo Fantasy Sports API to help manage your H2H categories fantasy baseball team.

## Features

- **Benched SP Alert** — Flags probable starting pitchers sitting on your bench
- **Weekly League Comparison** — Shows how your stats stack up against every team in the league this week
- **Yahoo OAuth** — Secure login with automatic token refresh

## Setup

### 1. Create a Yahoo Developer App

1. Go to https://developer.yahoo.com/apps/create/
2. Set **OAuth Client Type** to **Confidential Client**
3. Set **Redirect URI** to `https://localhost:3000/api/auth/callback/yahoo`
4. Enable **Fantasy Sports → Read** under API Permissions
5. Click **Create App** and note your **Client ID** and **Client Secret**

### 2. Configure Environment Variables

```bash
cp .env.example .env.local
```

Edit `.env.local` with your credentials:

```
YAHOO_CLIENT_ID=your_client_id_here
YAHOO_CLIENT_SECRET=your_client_secret_here
NEXTAUTH_URL=https://localhost:3000
NEXTAUTH_SECRET=any_random_string_here
```

Generate a secret with: `openssl rand -base64 32`

### 3. Run the Dev Server

```bash
npm install
npm run dev
```

The app runs on **https://localhost:3000** (HTTPS is required for Yahoo OAuth).
Your browser may warn about the self-signed certificate — this is normal for local dev.

## Tech Stack

- **Next.js 16** (App Router)
- **NextAuth.js** (Yahoo OAuth2 + token refresh)
- **Tailwind CSS + shadcn/ui**
- **Yahoo Fantasy Sports API**
