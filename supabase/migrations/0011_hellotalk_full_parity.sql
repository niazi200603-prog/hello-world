-- ============================================================================
-- MIGRATION 0011: HELLOTALK FULL PARITY & ENHANCED FEATURES (Part 1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE NOT NULL,
    coin_balance INTEGER DEFAULT 0 NOT NULL,
    vip_status BOOLEAN DEFAULT false NOT NULL,
    vip_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.user_wallets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own wallet"
    ON public.user_wallets FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own wallet"
    ON public.user_wallets FOR UPDATE
    USING (auth.uid() = user_id);

CREATE POLICY "System can insert wallet"
    ON public.user_wallets FOR INSERT
    WITH CHECK (auth.uid() = user_id OR auth.role() = 'service_role');


CREATE TABLE IF NOT EXISTS public.gift_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    recipient_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    room_id UUID,
    gift_name TEXT NOT NULL,
    coin_cost INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.gift_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their sent or received gifts"
    ON public.gift_transactions FOR SELECT
    USING (auth.uid() = sender_id OR auth.uid() = recipient_id);


CREATE TABLE IF NOT EXISTS public.profile_visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    visitor_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    visited_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(profile_id, visitor_id)
);

ALTER TABLE public.profile_visitors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view visitors to their profile"
    ON public.profile_visitors FOR SELECT
    USING (auth.uid() = profile_id OR auth.uid() = visitor_id);

CREATE POLICY "Users can record profile visits"
    ON public.profile_visitors FOR INSERT
    WITH CHECK (auth.uid() = visitor_id);

CREATE TABLE IF NOT EXISTS public.user_settings (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    show_like_count BOOLEAN DEFAULT true,
    show_gifting_level BOOLEAN DEFAULT true,
    birthday_notification BOOLEAN DEFAULT true,
    display_partner_tags BOOLEAN DEFAULT true,
    receive_voice_calls BOOLEAN DEFAULT true,
    show_following_followers BOOLEAN DEFAULT true,
    show_room_status BOOLEAN DEFAULT true,
    find_me_by_id BOOLEAN DEFAULT true,
    show_streak BOOLEAN DEFAULT true,
    hide_my_visits BOOLEAN DEFAULT false,
    dark_mode BOOLEAN DEFAULT true,
    app_language TEXT DEFAULT 'en',
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own settings"
    ON public.user_settings FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can upsert their own settings"
    ON public.user_settings FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.chat_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    partner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    pinned BOOLEAN DEFAULT false,
    translation_target TEXT DEFAULT 'en',
    hide_moments BOOLEAN DEFAULT false,
    dont_show_my_moments BOOLEAN DEFAULT false,
    receive_calls BOOLEAN DEFAULT true,
    show_streak BOOLEAN DEFAULT true,
    wallpaper TEXT DEFAULT 'default',
    UNIQUE(user_id, partner_id)
);

ALTER TABLE public.chat_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their chat settings"
    ON public.chat_settings FOR SELECT
    USING (auth.uid() = user_id);

CREATE POLICY "Users can modify their chat settings"
    ON public.chat_settings FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);


CREATE POLICY "Users can send gifts"
    ON public.gift_transactions FOR INSERT
    WITH CHECK (auth.uid() = sender_id);


CREATE TABLE IF NOT EXISTS public.doodles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    recipient_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    image_data TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.doodles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their sent or received doodles"
    ON public.doodles FOR SELECT
    USING (auth.uid() = sender_id OR auth.uid() = recipient_id);

CREATE POLICY "Users can send doodles"
    ON public.doodles FOR INSERT
    WITH CHECK (auth.uid() = sender_id);

CREATE TABLE IF NOT EXISTS public.room_games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL,
    game_type TEXT NOT NULL,
    state JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.room_games ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view room games"
    ON public.room_games FOR SELECT
    USING (true);

CREATE POLICY "Authenticated users can update room games"
    ON public.room_games FOR ALL
    USING (auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'authenticated');

ALTER PUBLICATION supabase_realtime ADD TABLE public.user_wallets;
ALTER PUBLICATION supabase_realtime ADD TABLE public.gift_transactions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.profile_visitors;
ALTER PUBLICATION supabase_realtime ADD TABLE public.doodles;
ALTER PUBLICATION supabase_realtime ADD TABLE public.room_games;
