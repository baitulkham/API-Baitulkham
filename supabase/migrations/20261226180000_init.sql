-- Bait Ul Kham ERP schema
-- Apply in Supabase SQL editor or via CLI.
-- All money is integer PKR. Quantities are numeric(14,3).

create extension if not exists pgcrypto;

do $$ begin
  create type product_segment as enum ('PERFUME', 'RAW', 'CAPS', 'TASBEEH', 'ACCESSORY');
exception when duplicate_object then null; end $$;

do $$ begin
  create type product_type as enum ('RAW_MATERIAL', 'FINISHED', 'TRADE_ITEM');
exception when duplicate_object then null; end $$;

do $$ begin
  create type shop_role as enum ('owner', 'manager', 'salesman');
exception when duplicate_object then null; end $$;

do $$ begin
  create type stock_direction as enum ('IN', 'OUT');
exception when duplicate_object then null; end $$;

do $$ begin
  create type stock_reason as enum ('SALE', 'PURCHASE', 'PRODUCTION', 'ADJUSTMENT');
exception when duplicate_object then null; end $$;

create table if not exists users (
  id text primary key,
  name text not null,
  phone text not null default '',
  pin_hash text not null,
  role shop_role not null,
  active boolean not null default true,
  token_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists products (
  id text primary key,
  name text not null,
  name_ur text not null default '',
  sku text not null,
  segment product_segment not null,
  type product_type not null,
  unit text not null default 'pcs',
  sale_price integer not null default 0 check (sale_price >= 0),
  cost_price integer not null default 0 check (cost_price >= 0),
  qty_on_hand numeric(14,3) not null default 0 check (qty_on_hand >= 0),
  low_stock_at numeric(14,3) not null default 0 check (low_stock_at >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_sku_unique unique (sku)
);

create table if not exists vendors (
  id text primary key,
  name text not null,
  phone text not null default '',
  city text not null default '',
  balance integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists customers (
  id text primary key,
  name text not null,
  phone text not null default '',
  balance integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sales (
  id text primary key,
  sold_at timestamptz not null default now(),
  customer_id text references customers(id),
  customer_name text not null,
  total integer not null check (total >= 0),
  paid integer not null check (paid >= 0),
  note text not null default '',
  sold_by_user_id text references users(id) on delete set null
);

create table if not exists sale_lines (
  id bigint generated always as identity primary key,
  sale_id text not null references sales(id) on delete cascade,
  product_id text not null references products(id),
  qty numeric(14,3) not null check (qty > 0),
  unit_price integer not null check (unit_price >= 0)
);

create table if not exists purchases (
  id text primary key,
  purchased_at timestamptz not null default now(),
  vendor_id text not null references vendors(id),
  total integer not null check (total >= 0),
  paid integer not null check (paid >= 0),
  note text not null default ''
);

create table if not exists purchase_lines (
  id bigint generated always as identity primary key,
  purchase_id text not null references purchases(id) on delete cascade,
  product_id text not null references products(id),
  qty numeric(14,3) not null check (qty > 0),
  unit_price integer not null check (unit_price >= 0)
);

create table if not exists expenses (
  id text primary key,
  spent_at timestamptz not null default now(),
  category text not null,
  amount integer not null check (amount > 0),
  note text not null default ''
);

create table if not exists recipes (
  id text primary key,
  name text not null,
  name_ur text not null default '',
  finished_product_id text not null references products(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists recipe_ingredients (
  recipe_id text not null references recipes(id) on delete cascade,
  product_id text not null references products(id),
  qty_per_unit numeric(14,3) not null check (qty_per_unit > 0),
  primary key (recipe_id, product_id)
);

create table if not exists production_runs (
  id text primary key,
  produced_at timestamptz not null default now(),
  recipe_id text not null references recipes(id),
  qty_produced numeric(14,3) not null check (qty_produced > 0),
  total_raw_cost integer not null default 0
);

create table if not exists stock_moves (
  id text primary key,
  moved_at timestamptz not null default now(),
  product_id text not null references products(id),
  direction stock_direction not null,
  qty numeric(14,3) not null check (qty > 0),
  reason stock_reason not null,
  ref_id text not null
);

create table if not exists device_tokens (
  token text primary key,
  user_id text not null references users(id) on delete cascade,
  platform text not null default 'web',
  updated_at timestamptz not null default now()
);

-- Covering / filter indexes. Keep them tight so writes stay cheap.
create index if not exists products_segment_idx on products (segment);
create index if not exists products_type_idx on products (type);
create index if not exists products_low_stock_idx on products (id)
  where qty_on_hand <= low_stock_at;
create index if not exists sales_sold_at_idx on sales (sold_at desc);
create index if not exists sales_seller_day_idx on sales (sold_by_user_id, sold_at desc);
create index if not exists sales_customer_idx on sales (customer_id, sold_at);
create index if not exists sale_lines_sale_idx on sale_lines (sale_id);
create index if not exists sale_lines_product_idx on sale_lines (product_id);
create index if not exists purchases_purchased_at_idx on purchases (purchased_at desc);
create index if not exists purchases_vendor_idx on purchases (vendor_id);
create index if not exists purchase_lines_purchase_idx on purchase_lines (purchase_id);
create index if not exists expenses_spent_at_idx on expenses (spent_at desc);
create index if not exists recipes_finished_idx on recipes (finished_product_id);
create index if not exists recipe_ingredients_product_idx on recipe_ingredients (product_id);
create index if not exists production_runs_recipe_idx on production_runs (recipe_id);
create index if not exists stock_moves_product_time_idx on stock_moves (product_id, moved_at desc);
create index if not exists device_tokens_user_idx on device_tokens (user_id);
create index if not exists users_role_active_idx on users (role, active);
create index if not exists customers_phone_idx on customers (phone);

alter table users enable row level security;
alter table products enable row level security;
alter table vendors enable row level security;
alter table customers enable row level security;
alter table sales enable row level security;
alter table sale_lines enable row level security;
alter table purchases enable row level security;
alter table purchase_lines enable row level security;
alter table expenses enable row level security;
alter table recipes enable row level security;
alter table recipe_ingredients enable row level security;
alter table production_runs enable row level security;
alter table stock_moves enable row level security;
alter table device_tokens enable row level security;

-- No anon/authenticated policies: the Express API uses the service role.
-- A leaked anon key cannot read shop data.

create or replace function new_id(prefix text)
returns text
language sql
volatile
as $$
  select prefix || '-' || replace(gen_random_uuid()::text, '-', '');
$$;

create or replace function shop_today_bounds(p_tz text default 'Asia/Karachi')
returns table (start_at timestamptz, end_at timestamptz, day date)
language sql
stable
as $$
  select
    (date_trunc('day', timezone(p_tz, now())) at time zone p_tz) as start_at,
    ((date_trunc('day', timezone(p_tz, now())) + interval '1 day') at time zone p_tz) as end_at,
    (timezone(p_tz, now()))::date as day;
$$;

create or replace function low_stock_products()
returns table (
  id text,
  name text,
  name_ur text,
  qty_on_hand numeric,
  unit text,
  low_stock_at numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.name_ur, p.qty_on_hand, p.unit, p.low_stock_at
  from products p
  where p.qty_on_hand <= p.low_stock_at
  order by p.name;
$$;

create or replace function create_sale(
  p_customer_id text,
  p_customer_name text,
  p_lines jsonb,
  p_paid integer,
  p_note text,
  p_sold_by text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id text := new_id('sale');
  v_now timestamptz := now();
  v_total integer := 0;
  v_credit integer;
  v_line jsonb;
  v_product products%rowtype;
  v_qty numeric(14,3);
  v_price integer;
  v_ids text[];
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'BAD_REQUEST: lines are required';
  end if;
  if p_paid is null or p_paid < 0 then
    raise exception 'BAD_REQUEST: paid is invalid';
  end if;

  select array_agg(distinct x.pid order by x.pid)
    into v_ids
  from (
    select value->>'product_id' as pid
    from jsonb_array_elements(p_lines)
  ) x;

  perform 1 from products where id = any(v_ids) order by id for update;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'BAD_REQUEST: qty must be > 0';
    end if;

    select * into v_product from products where id = v_line->>'product_id';
    if not found then
      raise exception 'NOT_FOUND: product %', v_line->>'product_id';
    end if;
    if v_product.type = 'RAW_MATERIAL' or v_product.sale_price <= 0 then
      raise exception 'BAD_REQUEST: product % is not sellable', v_product.name;
    end if;
    if v_product.qty_on_hand < v_qty then
      raise exception 'INSUFFICIENT_STOCK: % need %, have %', v_product.name, v_qty, v_product.qty_on_hand;
    end if;
    v_total := v_total + round(v_qty * v_price)::integer;
  end loop;

  insert into sales (id, sold_at, customer_id, customer_name, total, paid, note, sold_by_user_id)
  values (
    v_sale_id,
    v_now,
    nullif(p_customer_id, ''),
    coalesce(nullif(p_customer_name, ''), 'Walk-in Customer'),
    v_total,
    least(p_paid, v_total),
    coalesce(p_note, ''),
    p_sold_by
  );

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::integer;

    insert into sale_lines (sale_id, product_id, qty, unit_price)
    values (v_sale_id, v_line->>'product_id', v_qty, v_price);

    update products
      set qty_on_hand = qty_on_hand - v_qty,
          updated_at = v_now
      where id = v_line->>'product_id';

    insert into stock_moves (id, moved_at, product_id, direction, qty, reason, ref_id)
    values (new_id('mv'), v_now, v_line->>'product_id', 'OUT', v_qty, 'SALE', v_sale_id);
  end loop;

  v_credit := greatest(0, v_total - least(p_paid, v_total));
  if v_credit > 0 and p_customer_id is not null and p_customer_id <> '' and p_customer_id <> 'c1' then
    update customers
      set balance = balance + v_credit,
          updated_at = v_now
      where id = p_customer_id;
    if not found then
      raise exception 'NOT_FOUND: customer';
    end if;
  elsif p_customer_id is not null and p_customer_id <> '' then
    perform 1 from customers where id = p_customer_id;
    if not found then
      raise exception 'NOT_FOUND: customer';
    end if;
  end if;

  return jsonb_build_object('id', v_sale_id, 'total', v_total, 'paid', least(p_paid, v_total));
end;
$$;

create or replace function create_purchase(
  p_vendor_id text,
  p_lines jsonb,
  p_paid integer,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := new_id('pur');
  v_now timestamptz := now();
  v_total integer := 0;
  v_credit integer;
  v_line jsonb;
  v_product products%rowtype;
  v_qty numeric(14,3);
  v_price integer;
  v_new_qty numeric(14,3);
  v_new_cost integer;
  v_ids text[];
begin
  if p_vendor_id is null or p_vendor_id = '' then
    raise exception 'BAD_REQUEST: vendor is required';
  end if;
  perform 1 from vendors where id = p_vendor_id for update;
  if not found then
    raise exception 'NOT_FOUND: vendor';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'BAD_REQUEST: lines are required';
  end if;
  if p_paid is null or p_paid < 0 then
    raise exception 'BAD_REQUEST: paid is invalid';
  end if;

  select array_agg(distinct x.pid order by x.pid)
    into v_ids
  from (
    select value->>'product_id' as pid
    from jsonb_array_elements(p_lines)
  ) x;

  perform 1 from products where id = any(v_ids) order by id for update;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::integer;
    select * into v_product from products where id = v_line->>'product_id';
    if not found then
      raise exception 'NOT_FOUND: product %', v_line->>'product_id';
    end if;
    if v_product.type = 'FINISHED' then
      raise exception 'BAD_REQUEST: finished goods are produced, not purchased';
    end if;
    v_total := v_total + round(v_qty * v_price)::integer;
  end loop;

  insert into purchases (id, purchased_at, vendor_id, total, paid, note)
  values (v_id, v_now, p_vendor_id, v_total, least(p_paid, v_total), coalesce(p_note, ''));

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_qty := (v_line->>'qty')::numeric;
    v_price := (v_line->>'unit_price')::integer;
    select * into v_product from products where id = v_line->>'product_id';

    insert into purchase_lines (purchase_id, product_id, qty, unit_price)
    values (v_id, v_product.id, v_qty, v_price);

    v_new_qty := v_product.qty_on_hand + v_qty;
    v_new_cost := case
      when v_new_qty > 0 then round((v_product.cost_price * v_product.qty_on_hand + v_price * v_qty) / v_new_qty)::integer
      else v_price
    end;

    update products
      set qty_on_hand = v_new_qty,
          cost_price = v_new_cost,
          updated_at = v_now
      where id = v_product.id;

    insert into stock_moves (id, moved_at, product_id, direction, qty, reason, ref_id)
    values (new_id('mv'), v_now, v_product.id, 'IN', v_qty, 'PURCHASE', v_id);
  end loop;

  v_credit := greatest(0, v_total - least(p_paid, v_total));
  if v_credit > 0 then
    update vendors
      set balance = balance + v_credit,
          updated_at = v_now
      where id = p_vendor_id;
  end if;

  return jsonb_build_object('id', v_id, 'total', v_total, 'paid', least(p_paid, v_total));
end;
$$;

create or replace function run_production(
  p_recipe_id text,
  p_qty numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipe recipes%rowtype;
  v_ing record;
  v_raw products%rowtype;
  v_finished products%rowtype;
  v_need numeric(14,3);
  v_cost integer := 0;
  v_unit_cost integer;
  v_new_qty numeric(14,3);
  v_run_id text := new_id('prd');
  v_now timestamptz := now();
  v_ids text[];
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'BAD_REQUEST: qty must be > 0';
  end if;

  select * into v_recipe from recipes where id = p_recipe_id;
  if not found then
    raise exception 'NOT_FOUND: recipe';
  end if;

  select array_agg(product_id order by product_id)
    into v_ids
  from recipe_ingredients
  where recipe_id = p_recipe_id;

  if v_ids is null then
    raise exception 'BAD_REQUEST: recipe has no ingredients';
  end if;

  perform 1 from products
    where id = any(v_ids || v_recipe.finished_product_id)
    order by id
    for update;

  for v_ing in
    select product_id, qty_per_unit from recipe_ingredients where recipe_id = p_recipe_id
  loop
    v_need := v_ing.qty_per_unit * p_qty;
    select * into v_raw from products where id = v_ing.product_id;
    if not found or v_raw.qty_on_hand < v_need then
      raise exception 'INSUFFICIENT_STOCK: % need %, have %',
        coalesce(v_raw.name, v_ing.product_id), v_need, coalesce(v_raw.qty_on_hand, 0);
    end if;
    v_cost := v_cost + round(v_need * v_raw.cost_price)::integer;
  end loop;

  v_unit_cost := round(v_cost / p_qty)::integer;

  for v_ing in
    select product_id, qty_per_unit from recipe_ingredients where recipe_id = p_recipe_id
  loop
    v_need := v_ing.qty_per_unit * p_qty;
    update products
      set qty_on_hand = qty_on_hand - v_need,
          updated_at = v_now
      where id = v_ing.product_id;

    insert into stock_moves (id, moved_at, product_id, direction, qty, reason, ref_id)
    values (new_id('mv'), v_now, v_ing.product_id, 'OUT', v_need, 'PRODUCTION', v_run_id);
  end loop;

  select * into v_finished from products where id = v_recipe.finished_product_id;
  if not found then
    raise exception 'NOT_FOUND: finished product';
  end if;

  v_new_qty := v_finished.qty_on_hand + p_qty;
  update products
    set qty_on_hand = v_new_qty,
        cost_price = case
          when v_new_qty > 0 then round((v_finished.cost_price * v_finished.qty_on_hand + v_unit_cost * p_qty) / v_new_qty)::integer
          else v_unit_cost
        end,
        updated_at = v_now
    where id = v_finished.id;

  insert into stock_moves (id, moved_at, product_id, direction, qty, reason, ref_id)
  values (new_id('mv'), v_now, v_finished.id, 'IN', p_qty, 'PRODUCTION', v_run_id);

  insert into production_runs (id, produced_at, recipe_id, qty_produced, total_raw_cost)
  values (v_run_id, v_now, p_recipe_id, p_qty, v_cost);

  return jsonb_build_object('id', v_run_id, 'qtyProduced', p_qty, 'totalRawCost', v_cost);
end;
$$;

create or replace function dashboard_metrics(
  p_user_id text,
  p_role shop_role,
  p_tz text default 'Asia/Karachi'
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_today_sales integer := 0;
  v_today_count integer := 0;
  v_today_cash integer := 0;
  v_today_credit integer := 0;
  v_today_expense integer := 0;
  v_cogs integer := 0;
  v_inventory integer := 0;
  v_payable integer := 0;
  v_receivable integer := 0;
  v_my_sales integer := 0;
  v_my_count integer := 0;
  v_segments jsonb;
  v_low jsonb;
  v_recent_sales jsonb;
  v_recent_purchases jsonb;
begin
  select b.start_at, b.end_at into v_start, v_end from shop_today_bounds(p_tz) b;

  if p_role = 'salesman' then
    select coalesce(sum(total), 0), count(*)
      into v_my_sales, v_my_count
    from sales
    where sold_at >= v_start and sold_at < v_end
      and sold_by_user_id = p_user_id;

    select coalesce(jsonb_agg(row_to_json(s)::jsonb), '[]'::jsonb)
      into v_recent_sales
    from (
      select id, sold_at as date, customer_name as "customerName", total, paid
      from sales
      where sold_at >= v_start and sold_at < v_end
        and sold_by_user_id = p_user_id
      order by sold_at desc
      limit 8
    ) s;

    return jsonb_build_object(
      'myTodaySales', v_my_sales,
      'myTodayCount', v_my_count,
      'recentSales', v_recent_sales
    );
  end if;

  select coalesce(sum(total), 0), count(*), coalesce(sum(paid), 0),
         coalesce(sum(greatest(total - paid, 0)), 0)
    into v_today_sales, v_today_count, v_today_cash, v_today_credit
  from sales
  where sold_at >= v_start and sold_at < v_end;

  select coalesce(sum(amount), 0) into v_today_expense
  from expenses
  where spent_at >= v_start and spent_at < v_end;

  select coalesce(sum(round(sl.qty * p.cost_price)::integer), 0)
    into v_cogs
  from sales s
  join sale_lines sl on sl.sale_id = s.id
  join products p on p.id = sl.product_id
  where s.sold_at >= v_start and s.sold_at < v_end;

  select coalesce(sum(round(qty_on_hand * cost_price)::integer), 0) into v_inventory from products;
  select coalesce(sum(greatest(balance, 0)), 0) into v_payable from vendors;
  select coalesce(sum(greatest(balance, 0)), 0) into v_receivable from customers;

  select coalesce(jsonb_agg(jsonb_build_object(
      'segment', seg.segment,
      'value', coalesce(agg.value, 0),
      'qtyItems', coalesce(agg.qty_items, 0)
    ) order by seg.ord), '[]'::jsonb)
    into v_segments
  from (values
    (1, 'PERFUME'::product_segment),
    (2, 'RAW'::product_segment),
    (3, 'CAPS'::product_segment),
    (4, 'TASBEEH'::product_segment),
    (5, 'ACCESSORY'::product_segment)
  ) as seg(ord, segment)
  left join (
    select segment,
           sum(round(qty_on_hand * cost_price)::integer) as value,
           count(*) filter (where qty_on_hand > 0) as qty_items
    from products
    group by segment
  ) agg on agg.segment = seg.segment;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'nameUr', name_ur, 'qtyOnHand', qty_on_hand,
      'unit', unit, 'lowStockAt', low_stock_at
    ) order by name), '[]'::jsonb)
    into v_low
  from products
  where qty_on_hand <= low_stock_at;

  select coalesce(jsonb_agg(row_to_json(s)::jsonb), '[]'::jsonb)
    into v_recent_sales
  from (
    select id, sold_at as date, customer_name as "customerName", total, paid, sold_by_user_id as "soldByUserId"
    from sales
    where sold_at >= v_start and sold_at < v_end
    order by sold_at desc
    limit 8
  ) s;

  select coalesce(jsonb_agg(row_to_json(p)::jsonb), '[]'::jsonb)
    into v_recent_purchases
  from (
    select id, purchased_at as date, vendor_id as "vendorId", total, paid
    from purchases
    where purchased_at >= v_start and purchased_at < v_end
    order by purchased_at desc
    limit 6
  ) p;

  return jsonb_build_object(
    'todaySales', v_today_sales,
    'todaySalesCount', v_today_count,
    'todayCash', v_today_cash,
    'todayCredit', v_today_credit,
    'todayExpense', v_today_expense,
    'todayGrossHint', v_today_sales - v_cogs,
    'inventoryValue', v_inventory,
    'vendorPayable', v_payable,
    'customerReceivable', v_receivable,
    'bySegment', v_segments,
    'lowStock', v_low,
    'recentSales', v_recent_sales,
    'recentPurchases', v_recent_purchases
  );
end;
$$;

create or replace function customer_ledger(p_customer_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_customer customers%rowtype;
  v_net integer := 0;
  v_running integer;
  v_rows jsonb := '[]'::jsonb;
  v_sale record;
begin
  select * into v_customer from customers where id = p_customer_id;
  if not found then
    raise exception 'NOT_FOUND: customer';
  end if;

  select coalesce(sum(total - paid), 0) into v_net
  from sales
  where customer_id = p_customer_id;

  v_running := v_customer.balance - v_net;

  v_rows := v_rows || jsonb_build_array(jsonb_build_object(
    'id', 'opening',
    'date', coalesce((select min(sold_at) from sales where customer_id = p_customer_id), now()),
    'description', 'Opening balance / ابتدائی بیلنس',
    'debit', case when v_running > 0 then v_running else 0 end,
    'credit', case when v_running < 0 then abs(v_running) else 0 end,
    'balance', v_running
  ));

  for v_sale in
    select id, sold_at, total, paid, note
    from sales
    where customer_id = p_customer_id
    order by sold_at
  loop
    if v_sale.total > 0 then
      v_running := v_running + v_sale.total;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'id', v_sale.id || '-sale',
        'date', v_sale.sold_at,
        'description', 'Sale / فروخت' || case when v_sale.note <> '' then ' — ' || v_sale.note else '' end,
        'debit', v_sale.total,
        'credit', 0,
        'balance', v_running
      ));
    end if;
    if v_sale.paid > 0 then
      v_running := v_running - v_sale.paid;
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'id', v_sale.id || '-pay',
        'date', v_sale.sold_at,
        'description', 'Payment received / وصولی',
        'debit', 0,
        'credit', v_sale.paid,
        'balance', v_running
      ));
    end if;
  end loop;

  return jsonb_build_object(
    'customer', jsonb_build_object(
      'id', v_customer.id,
      'name', v_customer.name,
      'phone', v_customer.phone,
      'balance', v_customer.balance
    ),
    'rows', v_rows,
    'closingBalance', v_running
  );
end;
$$;

revoke all on function new_id(text) from public, anon, authenticated;
revoke all on function shop_today_bounds(text) from public, anon, authenticated;
revoke all on function low_stock_products() from public, anon, authenticated;
revoke all on function create_sale(text, text, jsonb, integer, text, text) from public, anon, authenticated;
revoke all on function create_purchase(text, jsonb, integer, text) from public, anon, authenticated;
revoke all on function run_production(text, numeric) from public, anon, authenticated;
revoke all on function dashboard_metrics(text, shop_role, text) from public, anon, authenticated;
revoke all on function customer_ledger(text) from public, anon, authenticated;

grant execute on function new_id(text) to service_role;
grant execute on function shop_today_bounds(text) to service_role;
grant execute on function low_stock_products() to service_role;
grant execute on function create_sale(text, text, jsonb, integer, text, text) to service_role;
grant execute on function create_purchase(text, jsonb, integer, text) to service_role;
grant execute on function run_production(text, numeric) to service_role;
grant execute on function dashboard_metrics(text, shop_role, text) to service_role;
grant execute on function customer_ledger(text) to service_role;
