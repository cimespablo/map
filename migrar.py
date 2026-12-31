# Pasa clientes.db (MVP anterior) a Atlas:  MONGO_URI="..." python migrar.py clientes.db
import sqlite3, sys
from api.index import coleccion

con = sqlite3.connect(sys.argv[1]); con.row_factory = sqlite3.Row
for fila in con.execute("SELECT * FROM clientes"):
    d = dict(fila); i = d.pop("id")
    coleccion().replace_one({"_id": i}, d, upsert=True)
    print("migrado", d.get("nombre") or i)
