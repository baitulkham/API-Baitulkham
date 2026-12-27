-- Enable Supabase table subscriptions for shop screens.
-- users / roles stay closed: the API uses the service role for auth.

do $$
declare
  t text;
begin
  foreach t in array array[
    'products',
    'vendors',
    'customers',
    'accounts',
    'transactions',
    'transaction_lines',
    'inventory_batches',
    'batch_moves',
    'sales',
    'sale_lines',
    'purchases',
    'purchase_lines',
    'expenses',
    'recipes',
    'recipe_ingredients',
    'production_runs',
    'stock_moves'
  ]
  loop
    execute format('alter table %I replica identity full', t);
    execute format('alter table %I enable row level security', t);
    execute format('grant select on table %I to anon, authenticated', t);
    execute format('drop policy if exists realtime_read on %I', t);
    execute format(
      'create policy realtime_read on %I for select to anon, authenticated using (true)',
      t
    );
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;
