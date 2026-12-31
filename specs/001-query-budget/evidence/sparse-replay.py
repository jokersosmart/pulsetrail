"""Additional synthetic workload distribution controls; native MySQL remains unverified."""
import ast,pathlib,json,sqlite3,datetime,math,time,statistics,hashlib
from pathlib import Path
p=Path('probe.py').read_bytes()
assert hashlib.sha1(b'blob '+str(len(p)).encode()+b'\0'+p).hexdigest()=='4d56bfac4e55b2048bb06963ecb87afd16e0a924'
q=Path('generated-sql.json').read_bytes()
assert hashlib.sha256(q).hexdigest()=='08533a38162bc8e94d237d80d207a1b2f1a3b82e66dc19ef1dd0c49d76a8534d'
nodes=[n for n in ast.parse(p).body if isinstance(n,ast.FunctionDef) and n.name in {'wire','streak','eval_old','eval_new','progress','make_db','collect'}]
assert len(nodes)==7
exec(compile(ast.Module(body=nodes,type_ignores=[]),'probe.py','exec'),globals())
old_sql=["SELECT activityDate FROM journeys WHERE userId=?","SELECT * FROM journeys WHERE userId=? AND activityDate=?","SELECT * FROM journeys WHERE userId=? ORDER BY startedAt DESC LIMIT 5000"]
gen=json.loads(q)
def measure(db,uid,date):
 a,_=collect(db,old_sql,uid,date);b=[db.execute(x['sql'],params).fetchall() for x,params in zip(gen,[(uid,),(uid,date),(uid,5000)])]
 oa,nb=eval_old(a),eval_new(b)
 assert oa==nb,(uid,oa,nb)
 return {'user_rows':db.execute('select count(*) from journeys where userId=?',(uid,)).fetchone()[0],
 'old_returned':[len(x) for x in a],'new_returned':[len(x) for x in b],
 'old_json_bytes':[wire(x) for x in a],'new_json_bytes':[wire(x) for x in b],
 'dates':len(nb['dates']),'count':nb['count_capped'],'distance':nb['distance'],'speed':nb['speed'],'streak':nb['streak'],'same':True}
out=[]
for name in ['dense20','sparse1','hotday']:
 db=make_db(5200,100,'normal')
 if name=='sparse1':db.execute("update journeys set activityDate=date('2026-01-02','+'||(id-1)||' days') where userId=1")
 if name=='hotday':db.execute("update journeys set activityDate='2026-01-02' where userId=1")
 db.commit()
 out.append({'shape':name,'heavy':measure(db,1,'2026-01-02'),'tiny':measure(db,2,'2026-01-02')})
 db.close()
print(json.dumps({'sqlite':sqlite3.sqlite_version,'cases':out},indent=2))
