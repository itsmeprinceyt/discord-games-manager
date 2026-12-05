# Games Manager Pro

A comprehensive dashboard application for discord game account management, built with Next.js. Create and manage bot accounts, track balances, analyze reports, and handle cross-trade entries all in one place.

## Features

### Account Management

- User Authentication - Secure sign-up and login with NextAuth, plus a password reset flow
- Bot Accounts - Create bot accounts under your main account and manage the bots inside each one
- Bot Selection - Easily manage and switch between different bot accounts
- Account Workspace - Every account gets its own Wallet, Manage Bots, Crosstrade, Currency Crosstrade and Analytics pages
- Blacklist Awareness - Bots blacklisted by an admin are hidden from balance views and rejected by the balance APIs

### Wallet & Finance

- Balance Tracking - Monitor balances per bot across different currency types (Tickets, Jade, Wist) with currency-aware colors
- Single Balance Edit - Update one bot balance at a time
- Bulk Edit Balances - Update every bot balance of a single account simultaneously
- Mass Update - From Manage Accounts, open a full-screen popup that lists every account with its bots and saves all balances in a single database transaction, so either every account updates or none of them change
- Voting - Mark a bot as voted, plus Vote All and Custom Vote (pick specific accounts and bots)

### Analytics & Reporting

- Interactive Charts - Visualize your data with beautiful, responsive charts using Recharts
- Multi-Period Reports - Daily, monthly, yearly and lifetime income views in one place
- Adaptive Buckets - Long histories automatically switch between monthly and yearly granularity
- Distribution Breakdowns - Toggle between account-wise and currency-wise distribution
- Detailed Trade Lists - Day-grouped trades with running totals for the selected month
- Export Functionality - Export reports and analytics data for external use
- Per-Account Analytics - The same reporting experience scoped to a single account
- Crosstrade Management - Handle entry crosstrades and currency-crosstrades efficiently
- Crosstrade Logs - Review all crosstrades and currency crosstrades in one place

### Dashboard & Productivity

- Overview Dashboard - Total accounts, total trades and recent activity at a glance
- Suggestions - A quick overview of accounts and their bots, filterable by bot and minimum balance with sortable columns
- My Notes - Personal markdown notes with drag-to-reorder and autosave
- Help & Support - Built-in contact page

### Administration

- Admin Dashboard - Platform-wide statistics and activity
- User Management - View and manage all users, ban or unban accounts
- Bot Management - Manage every bot in the system, including blacklisting
- Audit Logs - Searchable history of every user and system action
- Reset Password - Administrators can reset a user password, which revokes their active sessions

### Security

- Password Hashing - Secure password storage with bcryptjs
- Session Management - Secure session handling with NextAuth
- Per-Device Sessions - Session records are tracked individually and revoked when a password changes or an admin resets it
- Rate Limiting - IP-based rate limiting using Upstash Redis
- Banned User Gate - Banned users are blocked at the API layer
- Audit Logging - Mutating actions are recorded with the actor and change metadata

## Technology Stack

### Core Framework

- Next.js 16.1.4 - React framework with App Router
- React 19 - UI library
- TypeScript - Type safety and better developer experience

### Database & Caching

- MySQL2 - Primary database for storing user, bot and crosstrade data
- Upstash Redis - Rate limiting and caching

### Authentication

- NextAuth.js - Complete authentication solution
- bcryptjs - Password hashing

### UI Components & Styling

- Tailwind CSS - Utility-first CSS framework
- Motion / Framer Motion - Smooth animations
- Lucide React - Beautiful icons
- Recharts - Composable charting library

### Utilities

- Axios - HTTP client for API requests
- React Hot Toast - Elegant toast notifications
- UUID - Generate unique identifiers
- Vercel Analytics & Speed Insights - Usage and performance monitoring

## Project Structure

```text
src/
  app/
    (components)/     Shared UI (Balance modals, Analytics, Charts, Sidebar, ...)
    admin/            Admin area (users, bots, audit logs, reset password)
    api/              Route handlers for every feature
    dashboard/        User area (accounts, wallet, analytics, notes, settings, ...)
  hooks/              Custom React hooks
  lib/                Database and Redis clients
  types/              Shared DTOs and types
  utils/              Validators, CSS helpers, Redis keys, audit logger
```

## Installation

Clone the repository

```bash
git clone https://github.com/yourusername/games-manager-pro.git
cd games-manager-pro
```

Install dependencies

```bash
npm install
```

Set up environment variables
Create a `.env` file in the root directory and setup using the `.env.sample`

Start the development server

```bash
npm run dev
```

### Available Scripts

- npm run dev - Start development server with hot reload
- npm run build - Build the application for production
- npm run start - Start the production server
- npm run lint - Run ESLint for code linting

### Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch `(git checkout -b feature/AmazingFeature)`
3. Commit your changes `(git commit -m 'Add some AmazingFeature')`
4. Push to the branch `(git push origin feature/AmazingFeature)`
5. Open a Pull Request

## Links

1. Website: https://games-manager-pro.vercel.app/
2. YouTube Video: https://youtu.be/eDXwfjrHNUI
