# Truck Dash — Cliente local

Este es el companion local de **Truck Dash**, un tablero en tiempo real
gratuito para Euro Truck Simulator 2 y American Truck Simulator.

## Qué hace este programa (y qué no hace)

- Lee la telemetría en vivo del juego (posición, velocidad, combustible,
  carga, etc.) a través del **SDK de telemetría oficial de SCS Software**,
  mediante un segmento de memoria compartida que publica el plugin de
  telemetría adentro del juego (`Local\TruckDashTelemetry` el que instala
  Truck Dash, `Local\SCSTelemetry` el estándar que usan otras apps).
- Envía esos datos por una conexión WebSocket a un backend de relay
  (alojado en Railway), que los reenvía a tu navegador en
  [trucksim-dash.com](https://trucksim-dash.com).
- Abre tu navegador predeterminado apuntando a la web de Truck Dash, con un
  código de pairing de un solo uso para que solo tu propia sesión de
  navegador reciba tus datos.
- A pedido (ventana de Setup), copia el plugin del SDK de telemetría de SCS
  en la carpeta `bin\win_x64\plugins\` del juego, y lee la lista de
  bibliotecas de Steam para encontrar dónde está instalado el juego.
- Cuando tocás un botón en la botonera del tablero, le pide al plugin que lo
  apriete por el **SDK de entrada oficial de SCS** (el plugin solo puede
  apretar los 13 botones de la botonera). Si el plugin o el juego no toman
  esa entrada, y en los botones propios, aprieta teclas en la ventana del
  juego, con las asignaciones de tu propio `controls.sii`.
- Solo si lo permitís (pregunta una vez, y en Setup hay una casilla para
  cambiarlo), lee tu última partida guardada en las carpetas de perfil del
  juego (en la carpeta `userdata` de Steam con perfiles de Steam Cloud)
  para ver a dónde va el GPS del juego: la telemetría solo dice cuánto
  falta. Nunca escribe en la partida.

**No hace lo siguiente**:
- No lee, modifica ni accede a ningún archivo de tu computadora aparte de
  la memoria compartida de telemetría del juego, el `controls.sii` del juego
  (solo lectura, para la botonera), tu última partida (solo lectura, y solo
  si lo permitiste), el archivo del plugin que instala a pedido, y sus propios settings y log al lado del `.exe`.
- No requiere permisos de administrador.
- No recolecta ni guarda información personal. La telemetría se reenvía en
  vivo y no queda guardada del lado del servidor más allá de la sesión
  actual.
- No modifica el juego, tus partidas guardadas, ni interactúa con ningún
  sistema anti-trampas (ni ETS2 ni ATS tienen anti-cheat; la telemetría es
  una función oficialmente soportada por el juego).

## Código fuente

Todo el código fuente del cliente, el backend y la web está en este
repositorio, así que vos (o cualquiera) puede leer exactamente qué hace
antes de correrlo. Ver [`client.py`](client.py) y
[`tray_client.py`](tray_client.py) para el cliente en sí.

## Cómo correrlo

Descargá la última versión desde la
[página de Releases](https://github.com/Nethercap/truck-companion/releases),
descomprimila, y corré `TruckDash.exe`. Sin instalador, sin permisos de
administrador, sin necesitar Python — todo lo necesario ya viene incluido.

La primera vez se abre una ventana de **Setup & status** (la podés volver a
abrir cuando quieras desde el ícono de la bandeja). Encuentra tu instalación
de ETS2 / ATS a través de Steam e instala el plugin del SDK de telemetría de
SCS en el juego por vos con un click
(`<juego>\bin\win_x64\plugins\truckdash-telemetry.dll`). Reiniciá el juego
si estaba abierto. Nunca toca un `scs-telemetry.dll` que ya esté: otras apps
(Trucky, por ejemplo) traen ese archivo y revisan que nadie lo cambie, así
que Truck Dash instala el suyo al lado y andan las dos. ¿Instalación fuera de Steam? Usá "Add game folder..." y
elegí la carpeta del juego.

La misma ventana muestra el estado en vivo (esperando el juego / arriba del
camión / en vivo), tu código de pairing para el celular, una opción para
**iniciar Truck Dash con Windows** (el tablero se abre solo cuando arranca
el juego), y actualizaciones con un click cuando sale una versión nueva.

### ¿Misma WiFi? Modo LAN

Si tu celular o tablet está en la misma WiFi que la PC, la ventana de Setup
también muestra una **dirección LAN** (con un código QR para escanear). Eso
abre el tablero servido directo por el cliente (`http://<ip-de-tu-pc>:27765/app/`)
con un WebSocket directo — la menor latencia, sin código de pairing, y sigue
funcionando aunque se corte internet. El modo cloud con código sigue
funcionando al mismo tiempo.

En una instalación nueva el modo LAN arranca apagado: tocá **Prender** en
esa sección de Setup, o elegí "Dirección en la misma WiFi" en el menú de la
bandeja. Hasta entonces solo atiende a esta PC, así Windows no pregunta por
el firewall (ni, a un usuario estándar, por la clave de administrador) si
nunca usás un celular en tu WiFi. Una vez prendido, queda prendido hasta que
toques **Apagar** en la misma sección. Las instalaciones de antes de este
cambio lo siguen teniendo prendido, y también lo pueden apagar ahí.

**El modo LAN usa dos puertos y hacen falta los dos abiertos:**

| puerto | para qué | si está cerrado |
|---|---|---|
| 27765 (HTTP) | sirve la página del tablero | la página no carga |
| 27766 (WebSocket) | manda la telemetría en vivo | la página carga y queda vacía |

La segunda fila es la que confunde: con solo el 27765 abierto, el tablero
aparece y se queda sin datos, que parece un cliente roto y no un puerto
cerrado.

En Windows suele ser automático: al prender el modo LAN pregunta una vez si
permitís TruckDash en el firewall para redes privadas, y Permitir cubre los
dos. En Linux hay que
abrirlos a mano, por ejemplo:

```bash
sudo ufw allow 27765/tcp
sudo ufw allow 27766/tcp
```

Los dos se pueden cambiar con las variables de entorno
`TRUCKDASH_HTTP_PORT` y `TRUCKDASH_WS_PORT` si esos números chocan con algo.

### Windows SmartScreen ("aplicación no reconocida")

El `.exe` no tiene firma digital (los certificados cuestan dinero), así que
la primera vez Windows puede mostrar "Windows protegió tu PC". Tocá **Más
información → Ejecutar de todas formas**. Cada release lo compila GitHub
Actions desde el código fuente del tag y lista el SHA-256 de los archivos
para que verifiques lo que bajaste — o corrélo desde el código fuente (más
abajo).

### Control inteligente de aplicaciones de Windows ("bloqueó una aplicación que puede no ser segura")

En Windows 11 con el Control inteligente de aplicaciones (Smart App Control)
prendido, Windows puede decir que bloqueó una aplicación que puede no ser
segura y no abrir `TruckDash.exe`. Deja correr un programa solo si la nube de
Microsoft ya lo conoce o si tiene firma digital y, a diferencia de SmartScreen,
no tiene "Ejecutar de todas formas" ni excepción para un solo programa.
Desbloquear el archivo o ejecutarlo como administrador no sirve, y desde el
código fuente el juego igual no puede cargar el plugin de telemetría (la
ventana de Setup lo dice cuando pasa). Hasta que salga la versión firmada, la
única forma es apagarlo: **Seguridad de Windows → Control de aplicaciones y
navegador → Configuración del Control inteligente de aplicaciones →
Desactivado**. Las actualizaciones recientes de Windows 11 dejan volver a
prenderlo después; en las versiones más viejas, volver a prenderlo pide
reinstalar Windows. Microsoft Defender sigue protegiendo la PC igual.

### El antivirus marca TruckDash.exe (falso positivo)

Algunos antivirus lo marcan por cómo está empaquetado, no por lo que hace: es
un ejecutable de PyInstaller sin firma que se descomprime solo al arrancar, que
es justo lo que buscan los motores por heurística o machine learning. Microsoft
Defender marcó la 1.5.37 como `Trojan:Script/Sabsik.EN.A!ml` al bajarla: el
`!ml` quiere decir que es una sospecha del modelo, no un virus conocido. Cada
release es un archivo nuevo que Microsoft nunca vio, y lo marca hasta que se lo
reporta o lo corre suficiente gente.

Para verificar el tuyo, comparalo con el SHA-256 de la release (en PowerShell:
`Get-FileHash .\TruckDash-windows.zip`). Si coincide, podés agregar una
excepción, correr el cliente desde el código fuente (más abajo) o reportarlo a
tu antivirus ([Microsoft](https://www.microsoft.com/en-us/wdsi/filesubmission)),
que también ayuda a los demás. Las releases después de la 1.5.38 se arman con
un bootloader de PyInstaller compilado en GitHub en vez del que comparten todos
los programas de PyInstaller, y con las dependencias fijadas por hash. La firma
digital por [SignPath](https://signpath.org/) está en trámite; con ella se van
estos avisos.

### Instalación manual del plugin

Si preferís copiar el plugin vos mismo: bajalo de
[RenCloud/scs-sdk-plugin releases](https://github.com/RenCloud/scs-sdk-plugin/releases)
y copiá **solo el archivo `Win64\scs-telemetry.dll`** en la carpeta de
instalación de tu juego, dentro de `bin\win_x64\plugins\` (creá esa carpeta
`plugins` si no existe). El error más común es dejar el `.dll` directo en
`bin\win_x64\` en vez de la subcarpeta `plugins\`. Ese plugin sirve para
todo menos los trabajos con auto de ATS; el cliente trae adentro un fork que
también los lee (`vendor/truckdash-telemetry.dll`, licencia MIT, fuente en
`plugin/`).

Si el tablero sigue sin mostrar datos, hacé click derecho en el ícono de la
bandeja y elegí **"Show log file (troubleshooting)"** — te va a decir si el
plugin llegó a detectarse.

### Error de SSL "certificate has expired" al arrancar

Si el log muestra `SSLCertVerificationError: certificate has expired`
cuando el cliente intenta pedir un código de pairing, es un problema de tu
PC, no de los servidores de Truck Dash (nuestro certificado es válido —
podés comprobarlo vos mismo abriendo
https://truck-companion-production.up.railway.app/health en el navegador y
haciendo click en el candado). Las causas más comunes, en orden de
probabilidad:

1. **Tu antivirus está interceptando el tráfico HTTPS.** Kaspersky, ESET
   NOD32 y Avast son los más comunes — vuelven a firmar las conexiones HTTPS
   con su propio certificado, y si ese certificado está mal configurado,
   aparece exactamente este error. Probá desactivar temporalmente el
   "escaneo HTTPS" / "escaneo SSL/TLS" de tu antivirus (no el antivirus
   entero) y reintentá.
2. **El reloj de tu sistema está mal.** Aunque tengas "configurar hora
   automáticamente" activado, puede desincronizarse si hace tiempo que no
   sincroniza. Verificá que la fecha y hora sean realmente correctas (no
   solo que esté en "automático").

### Proxy, VPN o "ping booster"

El juego le pasa la telemetría a Truck Dash por memoria en tu propia PC,
así que un proxy puesto sobre el juego no cambia nada. Lo único que va por
internet es Truck Dash hablando con el relay, y Truck Dash respeta el proxy
configurado en Windows (o `HTTPS_PROXY`): un proxy puesto para todo el
sistema lo agarra también.

Desde la 1.5.19 el cliente prueba primero como dice el sistema y, si falla
y hay un proxy del sistema, prueba sin él. El log dice por dónde fue: una
línea `System proxy for the relay: ...` al arrancar, y `next attempt goes
direct, without the system proxy` cuando tuvo que saltearlo. Si no conecta
de ninguna de las dos formas, las líneas siguientes dicen por qué.

### Linux (con Proton)

El cliente anda bajo Proton y ya hay un tester con todo funcionando:
instalacion del plugin, codigo de pairing y modo LAN. Todavia no hay una
version nativa de Linux.

La regla que importa: **el cliente tiene que correr en el mismo prefijo de
Proton que el juego.** La telemetria que lee es un bloque de memoria
compartida con nombre, y en Wine esos nombres viven en el wineserver de cada
prefijo. Un cliente en otro prefijo no ve nada: ni error ni datos, silencio.

**Primero el juego, despues el cliente.** Steam corre una sola cosa por
prefijo a la vez, asi que lanzar los dos juntos desde Steam no funciona.

En [`linux/`](linux/) hay dos lanzadores listos, uno por juego:
`truckdash-ets2.desktop` y `truckdash-ats.desktop`. Apuntan al prefijo que
Steam crea para cada juego (`compatdata/227300` para ETS2, `compatdata/270880`
para ATS), asi que andan tal cual si jugas con el prefijo por defecto de
Steam. Se usan una vez que el juego ya esta abierto.

Las rutas de un `.desktop` no pasan por un shell, asi que `$HOME` y `~` no se
expanden: los archivos traen `YOURUSER` en su lugar. Se reemplaza por tu
usuario y se instalan, desde la carpeta donde los guardaste:

```sh
sed -i "s/YOURUSER/$USER/g" truckdash-*.desktop
cp truckdash-*.desktop ~/.local/share/applications/
```

Si ademas los queres en el escritorio, copialos a `~/Desktop`, corre
`chmod +x ~/Desktop/truckdash-*.desktop` y, en GNOME, clic derecho y "Permitir
lanzar".

Cambia las rutas si las tuyas son otras: un prefijo propio en vez del del
juego, otro build de Proton, o `TruckDash.exe` en otro lado que no sea
`~/Documents/truckdash/`.

Si preferis lanzar todo de una desde Steam, va esto en las opciones de inicio
del juego. Steam corre esta linea en un shell, asi que aca `$HOME` si anda, y
como el export vale tambien para el juego, los dos quedan en el mismo prefijo.
El sleep le da tiempo al juego a levantar el prefijo primero:

```
export STEAM_COMPAT_DATA_PATH="$HOME/Prefixes/TuPrefijo"; export STEAM_COMPAT_CLIENT_INSTALL_PATH="$HOME/.local/share/Steam"; (sleep 20 && "$HOME/.local/share/Steam/compatibilitytools.d/Proton-GE Latest/proton" run "$HOME/Documents/truckdash/TruckDash.exe") & exec %command%
```

Si usas algun envoltorio, va al final, por ejemplo
`exec gamescope -W 1920 -H 1080 -r 120 -- %command%`.

**Si ya tenes opciones de lanzamiento** (mangohud, `PROTON_LOG=1`,
overrides de DLL para un mod), no pueden quedar adelante de la linea. La
forma de siempre, `VAR=x mangohud %command%`, anda porque Steam le agrega el
juego al final; con la parte de Truck Dash en el medio, `mangohud` seguido
de `(` es un error de sintaxis del shell y no arranca nada, ni el juego.
Hay que moverlas:

- Las variables que tienen que llegarles a los dos (el prefijo,
  `PROTON_LOG`) van en el `export` del principio.
- Las variables y envoltorios que son solo para el juego van despues de
  `exec`, con `env`, asi no le llegan a Truck Dash:

```
export STEAM_COMPAT_DATA_PATH="$HOME/.local/share/Steam/steamapps/compatdata/270880" STEAM_COMPAT_CLIENT_INSTALL_PATH="$HOME/.local/share/Steam" PROTON_LOG=1; (sleep 20 && "$HOME/.local/share/Steam/compatibilitytools.d/GE-Proton11-7/proton" run "$HOME/Documents/truckdash/TruckDash.exe") & exec env MANGOHUD_CONFIG="fps_limit=60" WINEDLLOVERRIDES="dxgi,dinput8=n,b" mangohud %command%
```

Esa es para ATS (`270880`); para ETS2, `227300`. Con `PROTON_LOG=1`, Proton
escribe `steam-<app id>.log` en tu carpeta personal: es lo primero que hay
que mirar si arranca el juego y Truck Dash no.

**Lutris y protontricks no anduvieron para esto en las pruebas**, aun
apuntados al prefijo del juego con el mismo Proton. Arrancan Wine con su
propia configuracion, y el cliente terminaba en otro wineserver que el
juego: corria pero nunca veia el juego (su log no listaba ninguna ventana
del juego), o el que arrancaba segundo se colgaba. Lanzalo con el
`proton run` del propio Proton, como arriba.

Probado con **GE-Proton11-7**. El nombre de la carpeta dentro de
`compatibilitytools.d/` es el de tu build de Proton; los ejemplos de arriba
usan el de la maquina donde se probo.

Detalles de esa instalacion:

- El plugin se instala normal. Proton corre la version Windows del juego, asi
  que el `.dll` de Windows es el archivo correcto.
- Si la lista de juegos muestra el mismo juego dos veces, actualiza a 1.5.14
  o mas nuevo: las versiones anteriores comparaban las rutas como texto, y
  Wine llega a la misma carpeta por mas de un camino.
- El tablero puede tardar un poco mas en cargar el mapa en el celular que en
  la PC. Eso es la descarga de los datos del mapa, no el prefijo.
- Al cerrar el juego, Steam lo sigue mostrando como "Running" y no te deja
  volver a lanzarlo hasta que cierres tambien Truck Dash. Es por la misma
  razon por la que el cliente tiene que vivir en el prefijo del juego: hay un
  wineserver por prefijo y no termina hasta que se va el ultimo proceso de
  Wine, asi que el wrapper de Proton que lanzo Steam se queda esperando.
  Desde 1.5.15 el cliente se cierra solo cuando se cierra el juego, que es lo
  que suelta el prefijo. Es una casilla en Setup, activada por defecto solo
  bajo Proton. Espera a que la memoria compartida de la telemetria lleve un
  minuto ausente, asi estar en un menu o en pausa no cuenta como cerrar.

**¿No aparece el icono en la bandeja?** El icono no lo dibuja Truck Dash: lo
pasa a la bandeja de tu escritorio el `explorer.exe` de Wine del prefijo, y
eso solo funciona por X11 (el driver de Wayland de Wine no tiene bandeja). Ese
explorer lo arranca el juego, asi que manda como corre el juego: si corre con
el driver de Wayland de Wine (`PROTON_ENABLE_WAYLAND=1`, o un build de Proton
que lo usa por defecto) o adentro de gamescope, que es una pantalla aparte sin
bandeja, el icono no tiene donde ir, aunque Truck Dash sigue corriendo. En
GNOME la bandeja necesita ademas una extension (AppIndicator and
KStatusNotifierItem Support).

Para llegar a Setup sin el icono, lanza Truck Dash otra vez de la misma forma
(mismo build de Proton, mismo prefijo). En vez de abrir una segunda copia,
abre la ventana de Setup de la que ya esta corriendo, con el codigo de
pairing. Se cierra sola con el juego (ver arriba), asi que tampoco hace falta
el "Salir" de la bandeja.

**La version nativa de Linux del juego** es otra historia: necesita un plugin
de telemetria compilado para Linux, que existe como build de prueba pero
todavia nadie confirmo contra el juego, y no hay cliente nativo. Si jugas la
nativa y queres ayudar a probar, abri un issue.

## Compilarlo vos mismo

Si preferís no correr un `.exe` precompilado, podés correr el cliente
directo desde el código fuente (requiere Python 3.10+):

```
pip install -r requirements.txt
python tray_client.py
```

## Créditos

Gracias a quienes mandaron código:
[vladimirkutkovoy](https://github.com/vladimirkutkovoy) (el seguimiento del mapa, el
resumen de la ruta y el modo LAN por la dirección de la PC),
[RXTransit](https://github.com/RXTransit) (los accesos directos de Linux) y
[pauloo27](https://github.com/pauloo27) (Build my map con EAA). Y a todos los que
reportan errores y prueban las versiones nuevas en Discord y GitHub.

## Licencia

Copyright (C) 2026 Nethercap (Truck Dash). Truck Dash es software libre bajo
la GNU Affero General Public License v3.0 (`LICENSE.txt` en el zip): podés
usarlo, cambiarlo y compartirlo bajo esa licencia, y viene sin garantía. El
código está en <https://github.com/Nethercap/truck-companion>. La licencia
cubre el código, no el nombre ni el logo de Truck Dash: una versión
modificada lleva su propio nombre. `THIRD-PARTY-NOTICES.txt` lista el resto
del software que va adentro de `TruckDash.exe`, cada uno con su licencia.
