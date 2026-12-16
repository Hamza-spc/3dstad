CREATE TABLE reservations (
  fixture INTEGER NOT NULL,
  block INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  owner TEXT NOT NULL,
  booking TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (fixture,block,seat)
);
--> statement-breakpoint
CREATE INDEX visitor_orders ON reservations (owner, created);
