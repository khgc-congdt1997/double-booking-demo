-- One schedulable resource (a truck, a crew, a viewing room) and its bookings.
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS resources;

CREATE TABLE resources (
  id   integer PRIMARY KEY,
  name text    NOT NULL
);

CREATE TABLE bookings (
  id          bigserial   PRIMARY KEY,
  resource_id integer     NOT NULL REFERENCES resources (id),
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at < ends_at)
);

CREATE INDEX bookings_resource_time ON bookings (resource_id, starts_at, ends_at);

INSERT INTO resources (id, name) VALUES (1, 'Truck 1'), (2, 'Truck 2');
