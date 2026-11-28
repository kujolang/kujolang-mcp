-- Preserve retained marginals while allowing new bounded categories.
CREATE TABLE daily_metrics_v4 (
  day TEXT NOT NULL CHECK(length(day) = 10),
  dimension TEXT NOT NULL CHECK(dimension IN ('calls','tool','outcome','topic','item','profile','results','latency','revision','search_outcome','tool_error_reason','transport_rejection','discovery')),
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 128),
  count INTEGER NOT NULL DEFAULT 1 CHECK(count >= 0),
  PRIMARY KEY(day, dimension, value)
) WITHOUT ROWID;
INSERT INTO daily_metrics_v4 SELECT day, dimension, value, count FROM daily_metrics;
DROP TABLE daily_metrics;
ALTER TABLE daily_metrics_v4 RENAME TO daily_metrics;
INSERT INTO analytics_state(key,value) VALUES('error_reasons_since',strftime('%Y-%m-%dT%H:%M:%SZ','now'));
