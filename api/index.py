import os, secrets
from typing import Literal
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from pymongo import MongoClient

bearer = HTTPBearer(auto_error=False)
_cliente = None  # se reutiliza mientras la instancia serverless siga viva

def coleccion():
    global _cliente
    if _cliente is None:
        _cliente = MongoClient(os.environ["MONGO_URI"], maxPoolSize=5, serverSelectionTimeoutMS=5000)
    return _cliente[os.getenv("MONGO_DB", "reparto")][os.getenv("MONGO_COLLECTION", "clientes")]

def auth(c: HTTPAuthorizationCredentials | None = Depends(bearer)):
    clave = os.getenv("CLAVE")
    if not clave:  # sin clave configurada no se expone nada
        raise HTTPException(503, "Falta configurar CLAVE")
    if not c or not secrets.compare_digest(c.credentials.encode(), clave.encode()):
        raise HTTPException(401, "Clave incorrecta")

class Cliente(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    dia: Literal["Lu", "Ma", "Mi", "Ju", "Vi", "Sa"]
    nombre: str = Field("", max_length=120)
    direccion: str = Field("", max_length=200)
    telefono: str = Field("", max_length=40)

router = APIRouter(prefix="/api", dependencies=[Depends(auth)])

@router.get("/clientes")
def listar():
    return [{"id": d.pop("_id"), **d} for d in coleccion().find()]

@router.post("/clientes")
def guardar(c: Cliente):  # crea o edita
    coleccion().replace_one({"_id": c.id}, c.model_dump(exclude={"id"}), upsert=True)
    return c

@router.delete("/clientes/{id}")
def borrar(id: str):
    coleccion().delete_one({"_id": id})
    return {"ok": True}

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(router)
