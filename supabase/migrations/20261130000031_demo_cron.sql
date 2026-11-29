-- Restablece las cuentas de demostración una vez al día (después de las 3:00 a. m. de Managua).
-- Corre cada hora: la función solo actúa sobre las cuentas que aún no se restablecieron hoy.
select cron.schedule('eventos360-demo-reset', '41 * * * *', $$
  select net.http_post(url := 'https://xfcjljrlzlerizckaxut.supabase.co/functions/v1/demo',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{"action":"reset"}'::jsonb)
$$);
