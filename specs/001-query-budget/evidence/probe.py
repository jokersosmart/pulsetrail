"""Synthetic SQLite projection/aggregate experiment; not MySQL/Drizzle runtime."""
import sqlite3, json, datetime, hashlib, pathlib, math, statistics, time
SRC={'db.ts':'b97e9a92c0b8fbfcf3ec8631919c6cce34552771','schema.ts':'ff30b9d5d26a8120ffa36aceed07494b55dc3c50','tracker.ts':'50f620a37cc87154701a35e75ee9232228db1d5b','game.ts':'f96520c53490c65711cd7b2e90846fcd0a05b898'}
for fn,sha in SRC.items():
 p=pathlib.Path('source')/fn;b=p.read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==sha
old_sql=[
 "SELECT activityDate FROM journeys WHERE userId=?",
 "SELECT * FROM journeys WHERE userId=? AND activityDate=?",
 "SELECT * FROM journeys WHERE userId=? ORDER BY startedAt DESC LIMIT 5000"]
candidate_sql=[
 "SELECT DISTINCT activityDate FROM journeys WHERE userId=?",
 "SELECT COALESCE(SUM(distanceMeters),0),COALESCE(MAX(maxSpeedKmhX100),0) FROM journeys WHERE userId=? AND activityDate=?",
 "SELECT COUNT(*) FROM (SELECT id FROM journeys WHERE userId=? LIMIT 5000)"]
def wire(rows):return len(json.dumps(rows,separators=(',',':'),ensure_ascii=False).encode())
def streak(ds):
 u=sorted(set(ds),reverse=True)
 if not u:return 0
 n=1
 for a,b in zip(u,u[1:]):
  if datetime.date.fromisoformat(a)-datetime.date.fromisoformat(b)!=datetime.timedelta(days=1):break
  n+=1
 return n
def eval_old(results):
 dates,day,recent=results
 # DDL column order below matches source. Nonnegative speeds as validated by journeyInput.
 return {'dates':sorted(set(x[0] for x in dates)),'streak':streak(x[0] for x in dates),'count_capped':len(recent),'distance':sum(x[6] for x in day),'speed':max([0]+[x[9] for x in day])}
def eval_new(results):
 dates,day,recent=results
 return {'dates':sorted(set(x[0] for x in dates)),'streak':streak(x[0] for x in dates),'count_capped':recent[0][0],'distance':day[0][0],'speed':max(0,day[0][1])}
def progress(v,mission,target):return min(100,math.floor(v[mission]/target*100+0.5))
def make_db(n,amt,kind):
 db=sqlite3.connect(':memory:')
 db.executescript("""CREATE TABLE journeys(id INTEGER PRIMARY KEY,userId INTEGER NOT NULL,sessionKey TEXT NOT NULL,activityDate TEXT NOT NULL,startedAt INTEGER NOT NULL,endedAt INTEGER NOT NULL,distanceMeters INTEGER NOT NULL,durationSeconds INTEGER NOT NULL,avgSpeedKmhX100 INTEGER NOT NULL,maxSpeedKmhX100 INTEGER NOT NULL,rawPathJson TEXT NOT NULL,snappedPathJson TEXT,createdAt INTEGER NOT NULL); CREATE UNIQUE INDEX journeys_user_session_unique ON journeys(userId,sessionKey); CREATE INDEX journeys_user_date_idx ON journeys(userId,activityDate);""")
 path=json.dumps([{'lat':0,'lng':0,'recordedAt':i+1} for i in range(amt)],separators=(',',':'))
 start=datetime.date(2026,1,2)
 rows=[]
 for i in range(n):
  delta=i//20
  if kind=='gap':delta=(i//20)*2
  day=(start+datetime.timedelta(days=delta)).isoformat()
  rows.append((i+1,1,'synthetic-'+str(i),day,i,i+1,(i%17)*100,20,(i%10)*100,(i%30)*100,path,path if i%2==0 else None,i))
 # Distinct synthetic user deliberately uses same date, very large metrics; must be excluded.
 rows += [(n+1,2,'other-1','2026-01-02',10,11,999999,100,9999,9999,path,None,10)]
 db.executemany('INSERT INTO journeys VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',rows);db.commit()
 return db
def collect(db,sql,user,date):
 params=[(user,),(user,date),(user,)]
 t=time.perf_counter_ns(); result=[db.execute(q,p).fetchall() for q,p in zip(sql,params)];elapsed=(time.perf_counter_ns()-t)/1e6
 return result,elapsed
out=[]
for name,n,amt,kind,date in [
 ('empty',0,0,'normal','2026-01-02'),
 ('one_zero',1,5,'normal','2026-01-02'),
 ('missing_day',200,10,'normal','2026-12-01'),
 ('small_200',200,100,'normal','2026-01-02'),
 ('gap_1000',1000,100,'gap','2026-01-02'),
 ('limit_5200',5200,100,'normal','2026-01-02')]:
 db=make_db(n,amt,kind); a,msa=collect(db,old_sql,1,date); b,msb=collect(db,candidate_sql,1,date); old=eval_old(a); new=eval_new(b)
 checks={'date_set':old['dates']==new['dates'],'date_streak':old['streak']==new['streak'],'capped_count':old['count_capped']==new['count_capped']==min(n,5000),'day_distance':old['distance']==new['distance'],'day_speed':old['speed']==new['speed'],'distance_percent':progress(old,'distance',1000)==progress(new,'distance',1000),'speed_percent':progress(old,'speed',2000)==progress(new,'speed',2000),'first_achievement':(old['count_capped']>=1)==(new['count_capped']>=1),'tenant_control':old['speed']<9999 and new['speed']<9999}
 if not all(checks.values()):raise AssertionError((name,checks,old,new))
 old_rows=[len(x) for x in a];new_rows=[len(x) for x in b]; old_bytes=[wire(x) for x in a];new_bytes=[wire(x) for x in b]
 # seven paired warm runs, alternating order; timing includes query/fetch but excludes JSON serialization
 oldms=[];newms=[]
 for i in range(7):
  if i%2==0:
   _,t=collect(db,old_sql,1,date);oldms.append(t);_,t=collect(db,candidate_sql,1,date);newms.append(t)
  else:
   _,t=collect(db,candidate_sql,1,date);newms.append(t);_,t=collect(db,old_sql,1,date);oldms.append(t)
 plans={'old':[db.execute('EXPLAIN QUERY PLAN '+q,p).fetchall() for q,p in zip(old_sql,[(1,),(1,date),(1,)])],'candidate':[db.execute('EXPLAIN QUERY PLAN '+q,p).fetchall() for q,p in zip(candidate_sql,[(1,),(1,date),(1,)])]}
 out.append({'name':name,'n':n,'points_per_path':amt,'checks':checks,'old_rows':old_rows,'new_rows':new_rows,'old_bytes':old_bytes,'new_bytes':new_bytes,'p50_old_ms':statistics.median(oldms),'p50_new_ms':statistics.median(newms),'old_times':oldms,'new_times':newms,'query_plan':plans,'streak':new['streak'],'capped_count':new['count_capped'],'distance':new['distance'],'speed':new['speed']})
 db.close()
print(json.dumps({'sqlite':sqlite3.sqlite_version,'old_sql':old_sql,'candidate_sql':candidate_sql,'cases':out},indent=2))
