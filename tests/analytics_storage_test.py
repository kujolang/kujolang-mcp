"""Exercise actual SQLite semantics: atomic increments, bounds and retention."""
import sqlite3
from pathlib import Path
from datetime import datetime, timedelta, timezone
c=sqlite3.connect(':memory:')
c.executescript(Path('migrations/0001_analytics.sql').read_text())
query='INSERT INTO daily_metrics(day,dimension,value,count) VALUES(?,?,?,1) ON CONFLICT(day,dimension,value) DO UPDATE SET count=count+1'
today=datetime.now(timezone.utc).date()
for _ in range(100): c.execute(query,(str(today),'tool','get_kujo_overview'))
assert c.execute('SELECT count FROM daily_metrics').fetchone()[0]==100
for age in (29,30,31): c.execute(query,(str(today-timedelta(days=age)),'calls','tool'))
c.executescript(Path('migrations/0002_history.sql').read_text())
assert c.execute('SELECT COUNT(*) FROM daily_metrics').fetchone()[0]==4
assert c.execute("SELECT value FROM analytics_state WHERE key='details_since'").fetchone()
c.executescript(Path('migrations/0003_clients.sql').read_text())
c.executescript(Path('migrations/0004_error_attribution.sql').read_text())
assert c.execute('SELECT SUM(count) FROM daily_metrics').fetchone()[0]==103
assert c.execute("SELECT value FROM analytics_state WHERE key='error_reasons_since'").fetchone()
c.execute(query,(str(today),'tool_error_reason','get_catalog_item/catalog_item_not_found'))
c.executescript(Path('migrations/0005_feature_usage.sql').read_text())
assert c.execute('SELECT SUM(count) FROM daily_metrics').fetchone()[0]==104
assert c.execute("SELECT value FROM analytics_state WHERE key='features_since'").fetchone()
c.execute(query,(str(today),'quickstart','hello-world'))
for dimension,value in [('request','raw'),('tool','x'*129)]:
 try: c.execute(query,(str(today),dimension,value))
 except sqlite3.IntegrityError: pass
 else: raise AssertionError('schema accepted invalid dimensions')
print('SQLite aggregation, atomic upsert, schema bounds and long-term retention and additive migration passed')
