-- Optional second layer: the database itself refuses overlapping bookings for
-- the same resource, even if some code path forgets to take the lock.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings
  ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (resource_id WITH =, tstzrange(starts_at, ends_at) WITH &&);
