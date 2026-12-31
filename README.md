# Reparto · Distribuidora Rodríguez

## Deploy
1. MongoDB Atlas: crear cluster, usuario (Database Access) y permitir 0.0.0.0/0 (Network Access).
2. Subir esta carpeta a un repo privado de GitHub e importarlo en Vercel (preset: Other).
3. Settings → Environment Variables:
   - MONGO_URI = mongodb+srv://USUARIO:PASS@CLUSTER.mongodb.net/?retryWrites=true&w=majority
   - CLAVE = una clave larga
   - MONGO_DB = reparto (opcional)
   - MONGO_COLLECTION = clientes (opcional)
4. Redeploy.

## Instalar en el celular
Android (Chrome): menú ⋮ → Instalar app. iPhone (Safari): Compartir → Agregar a inicio.
Ingresar la clave DENTRO de la app instalada y esperar la primera sincronización.

## Prueba
Modo avión → agregar un cliente → ver "1 pendiente" → recuperar señal → "Sin pendientes".
