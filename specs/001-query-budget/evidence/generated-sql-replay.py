"""Execute actual Drizzle MySQL generated queries against synthetic SQLite, not native MySQL."""
import ast, pathlib, sqlite3, json, datetime, math, time, statistics, hashlib
src=pathlib.Path('probe.py').read_text()
ns=globals()
# Original test helpers (preserve frozen baseline probe and original result).
names={'wire','streak','eval_old','eval_new','progress','make_db','collect'}
mod=ast.parse(src); funcs=[n for n in mod.body if isinstance(n,ast.FunctionDef) and n.name in names]
assert len(funcs)==len(names)
exec(compile(ast.Module(body=funcs,type_ignores=[]),'probe.py','exec'),ns)
old_sql=["SELECT activityDate FROM journeys WHERE userId=?","SELECT * FROM journeys WHERE userId=? AND activityDate=?","SELECT * FROM journeys WHERE userId=? ORDER BY startedAt DESC LIMIT 5000"]
gen=json.loads(pathlib.Path('generated-sql.json').read_text())
assert len(gen)==3 and gen[0]['params']==[1] and gen[1]['params']==[1,'2026-01-02'] and gen[2]['params']==[1,5000]
assert all('rawpathjson' not in q['sql'].lower() and 'snappedpathjson' not in q['sql'].lower() for q in gen)
out=[]
for name,n,amt,kind,date in [('empty',0,0,'normal','2026-01-02'),('one_zero',1,5,'normal','2026-01-02'),('missing_day',200,10,'normal','2026-12-01'),('small_200',200,100,'normal','2026-01-02'),('gap_1000',1000,100,'gap','2026-01-02'),('limit_5200',5200,100,'normal','2026-01-02')]:
 db=make_db(n,amt,kind)
 old,_=collect(db,old_sql,1,date)
 params=[gen[0]['params'],[1,date],gen[2]['params']]
 new=[db.execute(q['sql'],p).fetchall() for q,p in zip(gen,params)]
 a,b=eval_old(old),eval_new(new)
 checks={'date_set':a['dates']==b['dates'],'streak':a['streak']==b['streak'],'cap':a['count_capped']==b['count_capped']==min(n,5000),'distance':a['distance']==b['distance'],'speed':a['speed']==b['speed'],'distance_percent':progress(a,'distance',1000)==progress(b,'distance',1000),'speed_percent':progress(a,'speed',2000)==progress(b,'speed',2000),'first_achievement':(a['count_capped']>=1)==(b['count_capped']>=1),'tenant':a['speed']<9999 and b['speed']<9999}
 assert all(checks.values()), (name,checks)
 out.append({'case':name,'checks':checks,'old_rows':[len(x) for x in old],'new_rows':[len(x) for x in new],'old_bytes':[wire(x) for x in old],'new_bytes':[wire(x) for x in new]})
 db.close()
print(json.dumps({'sqlite':sqlite3.sqlite_version,'checks':sum(sum(x['checks'].values()) for x in out),'cases':out},indent=2))
