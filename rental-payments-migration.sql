begin;
create table public.prestige_rental_payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.prestige_bookings(id),
  phase text not null check (phase in ('deposit','balance')),
  amount_cents integer not null check (amount_cents>0),
  state text not null default 'open' check (state in ('open','expired','paid')),
  stripe_session_id text unique,
  paid_at timestamptz
);
create unique index prestige_one_payment_per_phase on public.prestige_rental_payments(booking_id,phase) where state in ('open','paid');
alter table public.prestige_rental_payments enable row level security;
revoke all on public.prestige_rental_payments from public,anon,authenticated;
grant select on public.prestige_rental_payments to authenticated;
grant select,update(stripe_session_id) on public.prestige_rental_payments to service_role;
create policy "Renter views their own payment status" on public.prestige_rental_payments for select to authenticated
using (exists(select 1 from public.prestige_bookings b where b.id=booking_id and b.renter_id=(select auth.uid())));
create policy "Operations views rental payments" on public.prestige_rental_payments for select to authenticated
using ((select private.prestige_has_role(array['owner','manager','finance'])));

create function public.prestige_prepare_payment(renter uuid, code text, payment_phase text)
returns table (id uuid, amount_cents integer, stripe_session_id text)
language plpgsql security invoker set search_path='' as $$
declare
  booking public.prestige_bookings%rowtype;
  application public.prestige_rental_applications%rowtype;
  intent public.prestige_rental_payments%rowtype;
  charge integer;
begin
  select * into booking from public.prestige_bookings b where b.renter_id=renter and b.confirmation_code=upper(code) for update;
  if not found then raise exception 'Booking not found'; end if;
  select * into application from public.prestige_rental_applications a where a.booking_id=booking.id for update;
  if not found then raise exception 'No rental application found'; end if;
  if payment_phase='deposit' then
    if booking.status not in ('pending','confirmed') or application.deposit_received then raise exception 'Deposit is not due'; end if;
    charge:=application.deposit_cents;
  elsif payment_phase='balance' then
    if not application.deposit_received or booking.status not in ('confirmed','active')
      or lower(booking.rental_period)>(now() at time zone 'America/New_York')::date then raise exception 'Balance is due at pickup'; end if;
    charge:=booking.total_cents-application.deposit_cents;
  else raise exception 'Invalid payment type';
  end if;
  if charge<=0 then raise exception 'No payment is due'; end if;
  select * into intent from public.prestige_rental_payments p where p.booking_id=booking.id and p.phase=payment_phase and p.state in ('open','paid');
  if found and intent.state='paid' then raise exception 'This payment was already received'; end if;
  if found and intent.amount_cents<>charge then raise exception 'The booking amount changed. Contact Prestige before paying'; end if;
  if not found then
    insert into public.prestige_rental_payments(booking_id,phase,amount_cents) values(booking.id,payment_phase,charge) returning * into intent;
  end if;
  return query select intent.id,intent.amount_cents,intent.stripe_session_id;
end;
$$;

create function public.prestige_record_checkout(intent_id uuid, session_id text, cents integer, outcome text)
returns void language plpgsql security invoker set search_path='' as $$
declare intent public.prestige_rental_payments%rowtype;
begin
  select * into strict intent from public.prestige_rental_payments p where p.id=intent_id for update;
  if intent.amount_cents<>cents or (intent.stripe_session_id is not null and intent.stripe_session_id<>session_id) then
    raise exception 'Checkout does not match payment record';
  end if;
  if intent.state='paid' then return; end if;
  if outcome not in ('paid','expired') or outcome is null then raise exception 'Invalid Checkout outcome'; end if;
  if intent.state='expired' and outcome='paid' then raise exception 'Expired payment needs reconciliation'; end if;
  update public.prestige_rental_payments set state=outcome,stripe_session_id=session_id,
    paid_at=case when outcome='paid' then now() end where id=intent_id;
  if outcome='paid' and intent.phase='deposit' then
    update public.prestige_rental_applications set deposit_received=true where booking_id=intent.booking_id;
  end if;
end;
$$;
grant insert,update on public.prestige_rental_payments to service_role;
grant update (deposit_received) on public.prestige_rental_applications to service_role;
revoke all on function public.prestige_prepare_payment(uuid,text,text),public.prestige_record_checkout(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.prestige_prepare_payment(uuid,text,text),public.prestige_record_checkout(uuid,text,integer,text) to service_role;
create function private.prestige_guard_deposit_state()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.deposit_received is distinct from old.deposit_received then
    if not new.deposit_received and exists(select 1 from public.prestige_rental_payments p
      where p.booking_id=new.booking_id and p.phase='deposit' and p.state='paid') then
      raise exception 'A verified Stripe deposit cannot be cleared here';
    end if;
    if new.deposit_received and exists(select 1 from public.prestige_rental_payments p
      where p.booking_id=new.booking_id and p.phase='deposit' and p.state='open') then
      raise exception 'A Stripe checkout is still open. Wait for it to complete or expire';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.prestige_guard_deposit_state() from public,anon,authenticated;
create trigger prestige_guard_deposit_state before update of deposit_received on public.prestige_rental_applications
  for each row execute function private.prestige_guard_deposit_state();
commit;
