-- Dispensa: salvataggio di uno scontrino in una sola transazione.
-- Prima l'app faceva 4 chiamate (scontrino, cancella righe, righe, prezzi): se la rete cadeva
-- a metà si potevano perdere le righe. Ora o va tutto o non cambia niente.
-- security invoker: valgono le stesse regole RLS delle tabelle (ognuno solo i suoi dati).

create or replace function public.save_receipt(p_receipt jsonb, p_lines jsonb, p_prices jsonb default '[]')
returns public.receipts
language plpgsql
security invoker
set search_path = public
as $$
declare
  r public.receipts;
begin
  insert into public.receipts (id, chain_id, purchased_at, total, pant, status, photo_path, ocr_text, source, note)
  values (
    coalesce((p_receipt->>'id')::uuid, gen_random_uuid()),
    p_receipt->>'chain_id',
    (p_receipt->>'purchased_at')::timestamptz,
    (p_receipt->>'total')::numeric,
    coalesce((p_receipt->>'pant')::numeric, 0),
    coalesce(p_receipt->>'status', 'confirmed'),
    p_receipt->>'photo_path',
    p_receipt->>'ocr_text',
    coalesce(p_receipt->>'source', 'scan'),
    p_receipt->>'note'
  )
  on conflict (id) do update set
    chain_id = excluded.chain_id,
    purchased_at = excluded.purchased_at,
    total = excluded.total,
    pant = excluded.pant,
    status = excluded.status,
    photo_path = coalesce(excluded.photo_path, receipts.photo_path),
    ocr_text = coalesce(excluded.ocr_text, receipts.ocr_text),
    source = excluded.source,
    note = excluded.note
  returning * into r;

  -- Le righe si riscrivono da capo; prezzi e divisioni delle righe vecchie se ne vanno in cascata.
  delete from public.receipt_lines where receipt_id = r.id;

  insert into public.receipt_lines
    (id, receipt_id, position, raw_name, item_id, product_id, quantity, unit_size, unit, line_total, discount, is_pant, shared)
  select
    coalesce((e.j->>'id')::uuid, gen_random_uuid()), r.id, (e.ord - 1)::int,
    e.j->>'raw_name', (e.j->>'item_id')::uuid, (e.j->>'product_id')::uuid,
    coalesce((e.j->>'quantity')::numeric, 1), (e.j->>'unit_size')::numeric, e.j->>'unit',
    (e.j->>'line_total')::numeric, coalesce((e.j->>'discount')::numeric, 0),
    coalesce((e.j->>'is_pant')::boolean, false), coalesce((e.j->>'shared')::boolean, false)
  from jsonb_array_elements(coalesce(p_lines, '[]')) with ordinality as e(j, ord);

  if r.status = 'confirmed' then
    insert into public.prices (chain_id, item_id, product_id, price, price_per_unit, source, observed_at, receipt_line_id, ean, external_ref)
    select
      p->>'chain_id', (p->>'item_id')::uuid, (p->>'product_id')::uuid,
      (p->>'price')::numeric, (p->>'price_per_unit')::numeric, 'receipt',
      (p->>'observed_at')::date, (p->>'receipt_line_id')::uuid, null, null
    from jsonb_array_elements(coalesce(p_prices, '[]')) as p;
  end if;

  return r;
end;
$$;

revoke all on function public.save_receipt(jsonb, jsonb, jsonb) from public;
grant execute on function public.save_receipt(jsonb, jsonb, jsonb) to authenticated;
