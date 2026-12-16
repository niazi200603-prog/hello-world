# Project Architecture — HELLO WORLD

## Overview
**HELLO WORLD** is a production-grade, full-stack global language-exchange and social learning platform built with Next.js 15 (React 19), TypeScript, Tailwind CSS, Supabase (PostgreSQL, Realtime, Storage, Auth), and Google Gemini AI API (`gemini-3.5-flash-lite` / `gemma-4-31b-it`).

## Monorepo Layout
```
/workspaces/hello-world/
├── apps/
│   └── web/                   # Next.js 15 App Router frontend & API routes
│       ├── app/               # App router pages, layout, and components
│       │   ├── api/ai/        # Secure server-side Gemini AI integration
│       │   ├── dashboard/     # Main authenticated SPA tabs (Discover, Chat, Moments, Rooms, Live, Learn, AI Tutor, Teachers, VIP, Profile, Admin)
│       │   └── ...
│       └── lib/               # Supabase client, helpers, context
├── packages/
│   └── shared/                # Shared TypeScript types, constants, countries, languages
├── supabase/
│   └── migrations/            # SQL migration files (0001 to 0008)
├── DEVELOPMENT_STATUS.md      # Detailed completion status of all 38 parts
├── PROJECT_ARCHITECTURE.md    # This architecture document
└── ENVIRONMENT_SETUP.md       # Environment variables guide without secrets
