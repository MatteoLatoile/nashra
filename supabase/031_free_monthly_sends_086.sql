-- Nashra 086 — 15 envois mensuels pour Free uniquement.
-- Appliquer après SQL 029. Ne modifie ni prix, ni usages, ni autres limites.
BEGIN;
DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.nashra_plans WHERE slug = 'free'
      AND max_telegram_accounts = 1 AND max_active_groups = 2
      AND max_pending_schedules = 3 AND max_monthly_sends IN (10, 15)
  ) THEN
    RAISE EXCEPTION 'NASHRA_086: limites Free inattendues; vérifier SQL 029 avant de continuer';
  END IF;
END $preflight$;
UPDATE public.nashra_plans
SET max_monthly_sends = 15, updated_at = now()
WHERE slug = 'free' AND max_monthly_sends = 10;
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.nashra_plans WHERE slug = 'free'
      AND max_telegram_accounts = 1 AND max_active_groups = 2
      AND max_pending_schedules = 3 AND max_monthly_sends = 15
  ) THEN
    RAISE EXCEPTION 'NASHRA_086: vérification Free échouée';
  END IF;
END $verify$;
COMMIT;
