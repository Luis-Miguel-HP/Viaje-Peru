# Rumbo a Perú · v1.2 (Netlify)

Aplicación de ahorro familiar con guardado automático en la nube. No requiere un servidor propio, una base de datos instalada ni una segunda cuenta de proveedor. El frontend se publica desde `dist` y la API usa Netlify Functions y un almacén Netlify Blobs compartido por los despliegues del mismo sitio.

## Publicar desde GitHub (recomendado)

1. Descomprime el ZIP. Sube el **contenido completo de la carpeta Rumbo_a_Peru** a un repositorio (no solamente dist).
2. En Netlify, conecta ese repositorio al sitio existente o crea uno nuevo en el plan Free. Si conectas al sitio existente, conservas su dominio y puedes recuperar datos guardados en el mismo origen web.
3. En la configuración del proyecto de Netlify, abre Environment variables y agrega `RUMBO_PASSWORD` con una contraseña aleatoria y única de al menos 16 caracteres. No incluyas la contraseña en Git ni en archivos de dist. Configúrala antes de publicar. Comparte la contraseña solamente con familiares autorizados.
4. Netlify leerá `netlify.toml`: comando `npm run build`, carpeta de publicación `dist`, funciones `netlify/functions`. Ejecuta el despliegue de producción.
5. Abre el dominio HTTPS publicado e inicia sesión con la contraseña que configuraste.

No uses Netlify Drop para subir solo dist: esa modalidad no lleva la función ni sus dependencias.

## Alternativa: Netlify CLI

Con Node.js 22 instalado, desde la carpeta del proyecto:

    npm ci
    npx netlify-cli login
    npx netlify-cli link
    npm run build
    npx netlify-cli deploy --prod

Si todavía no tienes un sitio, créalo desde Netlify antes de enlazarlo. Configura RUMBO_PASSWORD en el dashboard **antes del deploy**. No crees uno distinto para cada actualización.

## Uso y recuperación de la versión anterior

- Registra, edita o elimina un aporte. La aplicación confirma la escritura cuando el almacenamiento responde.
- Abre la misma dirección HTTPS en el otro dispositivo. Verás los mismos datos después de iniciar sesión.
- Las vistas se actualizan al abrir la aplicación, volver a la pestaña, pulsar Actualizar y cada 60 segundos mientras la ventana está visible (sin interrumpir formularios abiertos).
- Si la versión 1.1 tenía datos en este mismo navegador y origen, abre primero la nueva versión allí. Con el almacén aún sin utilizar, pulsa **Recuperar datos anteriores**. Esta acción copia los registros al almacenamiento compartido y conserva los originales en el navegador.
- Si cambiaste de dominio, navegador o protocolo, el navegador no permite leer el almacenamiento anterior. En ese caso restaura un JSON de respaldo una sola vez. Si existen datos locales distintos en varios dispositivos, no se combinan automáticamente: verifica y conserva las copias antes de reemplazar nada.
- Los JSON y Excel permanecen como exportaciones opcionales; no son necesarios para el guardado cotidiano.
- Si dos personas editan simultáneamente el mismo registro compartido, una escritura obsoleta se rechaza. Cierra el formulario, revisa los cambios actualizados y vuelve a intentar.
- Si se pierde la conexión, la app muestra un aviso. No confirma guardados que no ha podido verificar. No hay modo offline; un formulario no enviado o una escritura todavía pendiente no está garantizada al cerrar.
- El acceso usa una contraseña compartida (sin cuentas individuales) y una cookie HttpOnly, Secure, SameSite Strict con duración máxima de 30 días; puedes cerrar sesión desde la interfaz. Usa una contraseña de alta entropía; no hay limitación propia de intentos ni auditoría por familiar. Rotar la contraseña y volver a desplegar invalida las sesiones de la versión nueva; no conserves acceso a despliegues antiguos con contraseñas anteriores.

## Límites y mantenimiento

Netlify Free con el modelo actual por créditos tiene 300 créditos al mes, con límite fijo. Las funciones, ancho de banda, solicitudes y despliegues consumen créditos; el sitio puede quedar temporalmente inaccesible al alcanzar ese límite. Los planes antiguos tienen reglas distintas. Comprueba el consumo de tu cuenta. La aplicación reduce consultas al pausar la actualización cuando no está visible y limita el documento JSON a 2 MB por solicitud.

El almacén de sitio `rumbo-peru-shared`, clave `family-record-v1`, es persistente entre despliegues del mismo sitio. No borres el proyecto ni el almacén. No uses un despliegue de prueba para modificar datos de producción. Puedes inspeccionarlo en Data & Storage > Blobs. Conserva una copia ocasional para emergencias, no para sincronizar.

Fuentes oficiales:
- https://docs.netlify.com/build/data-and-storage/netlify-blobs/
- https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/
- https://docs.netlify.com/build/functions/environment-variables/
- https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/

## Código y verificación

- dist/: interfaz original, lógica, estilos e imagen.
- netlify/functions/state.mjs: entrada de API y conexión a Netlify Blobs.
- lib/state.mjs: validación, autenticación, acceso y escrituras condicionales.
- tests/state.test.mjs: pruebas del API con almacén simulado.

Ejecuta `npm run build` y `npm test`. Las pruebas simulan dispositivos distintos, lecturas posteriores, eliminación, conflictos concurrentes, validación, acceso no autorizado y fallo de almacenamiento. La prueba final en Netlify requiere tu cuenta y un despliegue HTTPS. No se incluyen datos reales ni una contraseña.

