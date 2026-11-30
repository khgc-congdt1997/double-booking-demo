-- One schedulable resource (a truck, a crew, a viewing room) and its bookings.
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS resources;

CREATE TABLE resources (
  id   integer PRIMARY KEY,
  name text    NOT NULL
);

