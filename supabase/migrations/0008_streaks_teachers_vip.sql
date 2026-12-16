ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_vip boolean DEFAULT false;

UPDATE public.profiles
SET is_vip = true
WHERE id IN (
  SELECT id FROM auth.users WHERE email = 'niazi200603@gmail.com'
);