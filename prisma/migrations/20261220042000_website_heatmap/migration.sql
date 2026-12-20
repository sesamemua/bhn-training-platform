-- Daily marginals only. Never retain a cell/target pair or visitor record.
CREATE TABLE "WebsiteHeatDay" (
  day date NOT NULL,
  layout text NOT NULL,
  cells integer[] NOT NULL,
  targets integer[] NOT NULL,
  total integer NOT NULL CHECK (total BETWEEN 1 AND 50000),
  minute bigint NOT NULL,
  burst integer NOT NULL CHECK (burst BETWEEN 1 AND 300),
  PRIMARY KEY (day, layout)
);
CREATE TABLE "WebsiteHeatMaintenance" (id int PRIMARY KEY CHECK (id=1), cleaned date NOT NULL);
