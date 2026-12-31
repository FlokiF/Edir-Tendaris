import sqlite3
c = sqlite3.connect('data-windowed/app.db')
print([r[0] for r in c.execute('select name from sqlite_master')])
c.execute("insert or replace into settings(scope,key,value) values('','window','window')")
c.commit()
