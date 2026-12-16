# Environment Setup — HELLO WORLD

To run and deploy **HELLO WORLD**, configure the following environment variables in your deployment environment (e.g., Cloudflare Pages, Vercel, or local `.env.local` inside `apps/web/`):

### Required Environment Variables
1. **`NEXT_PUBLIC_SUPABASE_URL`**
   - *Description*: Your Supabase project URL (e.g., `https://your-project.supabase.co`).
2. **`NEXT_PUBLIC_SUPABASE_ANON_KEY`**
   - *Description*: Your Supabase anonymous/public API key.
3. **`GEMINI_API_KEY`**
   - *Description*: Your Google Gemini API key (kept strictly server-side in API routes `/api/ai`).

### Optional / Service Variables
- **`SUPABASE_SERVICE_ROLE_KEY`** (Optional for backend administrative scripts)

Never commit secret keys or service role keys to public source code repositories.
