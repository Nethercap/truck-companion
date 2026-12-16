package com.trucksimdash.app.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import android.os.Build
import android.os.SystemClock
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowColumn
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Navigation
import androidx.compose.material.icons.filled.PictureInPictureAlt
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Button
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.material.icons.filled.TurnRight
import androidx.compose.ui.unit.IntSize
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringArrayResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.trucksimdash.app.R
import com.trucksimdash.app.core.Ajustes
import com.trucksimdash.app.core.Preferencias
import com.trucksimdash.app.core.distancia
import com.trucksimdash.app.core.marcha
import com.trucksimdash.app.core.relojDelJuego
import com.trucksimdash.app.core.unidadVelocidad
import com.trucksimdash.app.core.usaMillas
import com.trucksimdash.app.core.velocidadEnUnidad
import com.trucksimdash.app.mapa.COLOR_OTRO
import com.trucksimdash.app.mapa.CatalogoMapas
import com.trucksimdash.app.mapa.ControlMapa
import com.trucksimdash.app.mapa.LngLat
import com.trucksimdash.app.mapa.MapaNativo
import com.trucksimdash.app.mapa.MarcaJugador
import com.trucksimdash.app.mapa.Proyecciones
import com.trucksimdash.app.mapa.VarianteMapa
import com.trucksimdash.app.mapa.rumboDeGrillaAGeo
import com.trucksimdash.app.nav.EstadoNav
import com.trucksimdash.app.nav.MarcaConvoy
import com.trucksimdash.app.nav.MotorNav
import com.trucksimdash.app.nav.ParadaBusNav
import com.trucksimdash.app.nav.ParadaNav
import com.trucksimdash.app.nav.ResumenNav
import com.trucksimdash.app.nav.SugerenciaNav
import com.trucksimdash.app.nav.WaypointNav
import com.trucksimdash.app.telemetria.EstadoSesion
import com.trucksimdash.app.telemetria.Telemetria
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.roundToInt

/** El mapa propio: el camion en vivo, por donde paso y quien anda cerca. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MapaScreen(
    estado: EstadoSesion,
    ajustes: Ajustes,
    catalogo: CatalogoMapas,
    prefs: Preferencias,
    motor: MotorNav,
    alReportar: () -> Unit,
    alConvoy: () -> Unit,
    alFlotante: () -> Unit = {},
    /** En la ventana chica: sin botones, y el camion siempre en el centro con el rumbo arriba. */
    flotante: Boolean = false,
    /** "Mover los botones": los bloques se arrastran y se agrandan (el modo acomodar de la web). */
    acomodando: Boolean = false,
    alAcomodado: () -> Unit = {},
    alConectar: () -> Unit,
) {
    val convoy by motor.convoy.collectAsStateWithLifecycle()
    val rutaConvoy by motor.rutaConvoy.collectAsStateWithLifecycle()
    var tarjetaAbierta by rememberSaveable { mutableStateOf<String?>(null) }
    var mensajesAbiertos by remember { mutableStateOf(false) }
    val nav by motor.estado.collectAsStateWithLifecycle()
    val ruta by motor.ruta.collectAsStateWithLifecycle()
    val trazos by motor.trazos.collectAsStateWithLifecycle()
    val bajando by motor.bajando.collectAsStateWithLifecycle()
    val ocupado by motor.ocupado.collectAsStateWithLifecycle()
    var control by remember { mutableStateOf<ControlMapa?>(null) }
    var versionEstilo by remember { mutableIntStateOf(0) }
    var seguir by rememberSaveable { mutableStateOf(true) }
    var conRumbo by rememberSaveable { mutableStateOf(flotante) }
    var hojaAbierta by rememberSaveable { mutableStateOf(false) }
    var camara by remember { mutableIntStateOf(0) }
    val apariencia by motor.apariencia.collectAsStateWithLifecycle()
    val vibrar = LocalHapticFeedback.current
    val t = estado.telemetria
    val juego = t?.juego

    val mirando = convoy?.mirando == true
    val varianteMirada = convoy?.varianteMirada
    val variante: VarianteMapa? = remember(juego, estado.mods, catalogo, varianteMirada) {
        val id = if (juego != null) {
            catalogo.resolver(juego, estado.mods, prefs.mapaManual(juego))
        } else {
            varianteMirada ?: prefs.ultimaVariante ?: "ets2"
        }
        catalogo.variantes[id] ?: catalogo.variantes[juego ?: "ets2"]
    }

    LaunchedEffect(control, variante) {
        val c = control ?: return@LaunchedEffect
        val v = variante ?: return@LaunchedEffect
        prefs.ultimaVariante = v.id
        c.cargar(v) { versionEstilo++ }
    }
    LaunchedEffect(control, seguir) { control?.seguir = seguir }
    LaunchedEffect(control, flotante) { control?.mostrarBrujula(!flotante) }
    LaunchedEffect(control, conRumbo) { control?.conRumbo = conRumbo }
    LaunchedEffect(control, ajustes.vista3d) { control?.vista3d = ajustes.vista3d }
    // El zoom elegido en Ajustes vale con el norte arriba y con el rumbo: aca el mapa siempre guia,
    // no hay un modo navegacion aparte como en la web. Lo de Ajustes, mientras la navegacion no
    // dijo nada: asi el primer dato ya cae en ese zoom.
    val ajustesNav by motor.ajustesNav.collectAsStateWithLifecycle()
    // Inclinado, un poco mas cerca, como la web con la vista 3D (navTargetZoom).
    val inclinado = conRumbo && ajustes.vista3d && !apariencia.liviano
    LaunchedEffect(control, inclinado, nav.zoomNav, nav.zoomNav3d, ajustesNav?.zoomNav) {
        ((if (inclinado) nav.zoomNav3d else nav.zoomNav) ?: ajustesNav?.zoomNav)?.let { control?.zoomObjetivo = it }
    }
    // Pellizcar deja el zoom de la mano hasta recentrar, cambiar de vista o elegir otro en Ajustes
    // (applyNavZoom en la web): si no, mover el deslizador no hacia nada.
    var zoomAMano by remember { mutableStateOf(false) }
    LaunchedEffect(ajustesNav?.zoomNav, ajustesNav?.zoomAuto) { zoomAMano = false }
    LaunchedEffect(control, zoomAMano) { control?.zoomAMano = zoomAMano }
    // Soltar el mapa vuelve a seguir al camion a los 10 s, como la web (MAP_FOLLOW_DELAY_MS); el
    // boton de recentrar es para volver en el acto. Ir a un companero del convoy no cuenta.
    var soltadoEn by remember { mutableLongStateOf(0L) }
    LaunchedEffect(soltadoEn, seguir, mirando) {
        if (seguir || soltadoEn == 0L || mirando) return@LaunchedEffect
        delay(VOLVER_A_SEGUIR_MS)
        seguir = true
    }
    // El que mira sin juego no tiene camion que seguir: se encuadra a los que estan.
    var encuadrado by remember(control, versionEstilo, convoy?.codigo) { mutableStateOf(false) }
    LaunchedEffect(control, versionEstilo, mirando, convoy?.marcas) {
        val marcas = convoy?.marcas.orEmpty()
        if (!mirando || encuadrado || marcas.isEmpty() || versionEstilo == 0) return@LaunchedEffect
        control?.encuadrar(marcas.map { LngLat(it.lng, it.lat) })
        encuadrado = true
    }
    // "Que se desvanezcan mientras manejas y vuelvan al tocar": BTN_IDLE_MS en la web.
    // El toque va en un arreglo y no en un estado: arrastrando el mapa llegan muchos por segundo, y
    // la pantalla no tiene por que rehacerse en cada uno.
    val ultimoToqueMs = remember { longArrayOf(SystemClock.uptimeMillis()) }
    var botonesQuietos by remember { mutableStateOf(false) }
    LaunchedEffect(apariencia.desvanecerBotones) {
        botonesQuietos = false
        while (apariencia.desvanecerBotones) {
            delay(1000)
            botonesQuietos = SystemClock.uptimeMillis() - ultimoToqueMs[0] >= BOTONES_QUIETOS_MS
        }
    }
    val opacidadBotones by animateFloatAsState(if (botonesQuietos) 0.3f else 1f, label = "botones")
    LaunchedEffect(control, versionEstilo, ruta) { control?.ponerRuta(ruta) }
    LaunchedEffect(control, versionEstilo, nav.destino) { control?.ponerDestino(nav.destino) }
    val capas by motor.capas.collectAsStateWithLifecycle()
    LaunchedEffect(control, versionEstilo, capas) { control?.ponerCapas(capas) }
    LaunchedEffect(control, versionEstilo, rutaConvoy) { control?.ponerRutaConvoy(rutaConvoy) }
    LaunchedEffect(control, versionEstilo, nav.waypoints) {
        control?.ponerWaypoints(nav.waypoints.map { LngLat(it.lng, it.lat) })
    }
    // Tocar una parada numerada abre un menu ahi para sacarla: se guarda la parada y no su
    // numero, que cambia si mientras tanto se alcanza la de antes.
    var paradaTocada by remember { mutableStateOf<ParadaTocada?>(null) }
    val waypointsAlDia by rememberUpdatedState(nav.waypoints)
    LaunchedEffect(control, mirando, flotante) {
        control?.alTocarWaypoint = if (mirando || flotante) null else { i, donde ->
            waypointsAlDia.getOrNull(i)?.let { paradaTocada = ParadaTocada(it, donde.x, donde.y) }
        }
    }
    LaunchedEffect(nav.waypoints, mirando) {
        paradaTocada?.let { if (mirando || it.parada !in nav.waypoints) paradaTocada = null }
    }

    LaunchedEffect(control, versionEstilo, t?.x, t?.z, t?.rumbo) {
        val c = control ?: return@LaunchedEffect
        val x = t?.x
        val z = t?.z
        if (x != null && z != null) c.ponerCamion(x, z, t.rumbo)
    }
    LaunchedEffect(control, versionEstilo, estado.rastro) {
        val c = control ?: return@LaunchedEffect
        c.ponerRastro(estado.rastro.mapNotNull { c.proyectar(it.x, it.z) })
    }
    LaunchedEffect(control, versionEstilo, estado.otros, estado.jugadoresTmp, ajustes.mostrarOtros, ajustes.mostrarTmp, variante, convoy?.marcas) {
        val c = control ?: return@LaunchedEffect
        val v = variante ?: return@LaunchedEffect
        // Los del convoy son los companeros: no dependen de "ver a otros conductores".
        val delConvoy = convoy?.marcas.orEmpty().map {
            MarcaJugador("c" + it.id, LngLat(it.lng, it.lat), it.rumbo, it.color, it.nombre, pausado = it.tenue, seguido = true)
        }
        val p = Proyecciones.de(v.proyeccion)
        val cerca = if (!ajustes.mostrarOtros) emptyList() else estado.otros.map {
            MarcaJugador("o" + it.id, p.aLngLat(it.x, it.z), 0.0, COLOR_OTRO, "", pausado = false, seguido = false)
        }
        val tmp = if (!ajustes.mostrarTmp) emptyList() else estado.jugadoresTmp.map {
            MarcaJugador(
                "t" + it.id,
                p.aLngLat(it.x, it.z),
                rumboDeGrillaAGeo(it.rumbo, it.x, it.z, p),
                COLOR_OTRO,
                it.nombre,
                pausado = false,
                seguido = false,
            )
        }
        c.ponerJugadores(cerca + tmp + delConvoy)
    }

    var area by remember { mutableStateOf(IntSize.Zero) }
    Box(
        Modifier.fillMaxSize().onSizeChanged { area = it }.pointerInput(Unit) {
            // Sin consumir nada: el toque sigue viaje al mapa o al boton.
            awaitPointerEventScope {
                while (true) {
                    awaitPointerEvent(PointerEventPass.Initial)
                    ultimoToqueMs[0] = SystemClock.uptimeMillis()
                    botonesQuietos = false
                }
            }
        },
    ) {
        MapaNativo(Modifier.fillMaxSize()) { c ->
            c.alMoverCamara = { camara++ }
            c.alMoverConLaMano = {
                seguir = false
                soltadoEn = 0L
            }
            c.alSoltarElMapa = { soltadoEn = SystemClock.uptimeMillis() }
            c.alZoomearConLaMano = { zoomAMano = true }
            c.alMantenerApretado = { p ->
                vibrar.performHapticFeedback(HapticFeedbackType.LongPress)
                motor.waypointEnMapa(p.lng, p.lat)
            }
            control = c
        }

        val giro = nav.giro
        if (flotante) {
            ContenidoFlotante(t, usaMillas(ajustes.unidades, t?.juego), nav)
            return@Box
        }
        Acomodable(
            ajustes.disposicion[BLOQUE_GIRO],
            area,
            acomodando,
            porDefecto = Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(10.dp),
            movido = Modifier.widthIn(max = 460.dp),
            alCambiar = { prefs.ponerBloque(BLOQUE_GIRO, it) },
        ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            // Acomodando sin ruta: algo del tamano del panel, para tener que mover.
            if (acomodando && giro == null) MuestraDeBloque(Icons.Filled.TurnRight)
            convoy?.takeIf { it.mirando }?.let { co ->
                AvisoConBoton("${co.t("chipSpectator")} · ${co.codigo.orEmpty()}", co.t("close")) { motor.convoyDejarDeMirar() }
            }
            if (giro != null) {
                PanelGiro(giro, nav.carriles, trazos, nav.proximaCiudad, senales = nav.senales)
            } else if (nav.rutaOculta) {
                // El destino sigue ahi, y la salida a la vista (ver CLAUDE.md, supuesto 8).
                AvisoConBoton(nav.textoRutaOculta, nav.textoMostrarRuta) { motor.mostrarRuta() }
            } else if (t != null && nav.sinRuta != null && !mirando && !ocupado) {
                AvisoMapa(nav.sinRuta.orEmpty())
                // El GPS del juego va a algun lado que la app no sabe: las empresas a esa distancia.
                if (nav.adivinanzas.isNotEmpty()) {
                    Adivinanzas(nav.textoAdivinanzas, nav.adivinanzas) { motor.elegirAdivinanza(it) }
                }
            }
            nav.parada?.takeIf { !mirando }?.let { p -> ParadaDelResumen(p) { motor.sacarWaypoint(0) } }
            nav.paradaBus?.takeIf { !mirando }?.let { ParadaDeBus(it) }
            nav.avisoGuardar?.takeIf { !mirando }?.let { AvisoCerrable(it) { motor.cerrarAvisoGuardar() } }
            nav.sugerencia?.let { s ->
                SugerenciaParada(s, alAceptar = { motor.aceptarSugerencia() }, alCerrar = { motor.cerrarSugerencia() })
            }
            nav.avisoRuta?.let { AvisoMapa(it) }
            nav.vozEnOtro?.let { AvisoConBoton(it, nav.textoVozAca) { motor.traerVoz() } }
            if (bajando > 0) AvisoMapa(stringResource(R.string.nav_bajando))
            if (ocupado) AvisoMapa(stringResource(R.string.nav_calculando))
            convoy?.takeIf { it.enSala && it.tarjetas.isNotEmpty() }?.let { co ->
                TarjetasConvoy(co) { id ->
                    tarjetaAbierta = id
                    co.marcas.firstOrNull { it.id == id }?.let { m ->
                        seguir = false
                        soltadoEn = 0L
                        control?.irA(LngLat(m.lng, m.lat))
                    }
                }
            }
        }
        }

        variante?.takeIf { giro == null && nav.sinRuta == null }?.let { v ->
            Surface(
                shape = MaterialTheme.shapes.small,
                color = Paleta.Fondo.copy(alpha = 0.78f),
                modifier = Modifier.align(Alignment.TopStart).padding(12.dp).widthIn(max = 240.dp),
            ) {
                Text(
                    v.nombre,
                    style = MaterialTheme.typography.labelMedium,
                    color = Paleta.Texto,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }

        // De costado no entran uno arriba del otro: con el convoy pisaban el panel del giro.
        val pantalla = LocalConfiguration.current
        // Lo que ocupan los botones, con su margen: el panel de abajo termina antes (MiniHud).
        var anchoBotones by remember { mutableIntStateOf(0) }
        val botonesMovidos = ajustes.disposicion[BLOQUE_BOTONES] != null
        Acomodable(
            ajustes.disposicion[BLOQUE_BOTONES],
            area,
            acomodando,
            porDefecto = Modifier.align(Alignment.BottomEnd).onSizeChanged { anchoBotones = it.width }.padding(12.dp),
            alCambiar = { prefs.ponerBloque(BLOQUE_BOTONES, it) },
        ) {
        FlowColumn(
            Modifier.alpha(if (acomodando) 1f else opacidadBotones),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            maxItemsInEachColumn = if (pantalla.screenWidthDp > pantalla.screenHeightDp) 4 else 8,
        ) {
            convoy?.takeIf { it.enSala && !it.mirando }?.let { co ->
                Box {
                    BotonMapa(Icons.AutoMirrored.Filled.Chat, co.t("convoyMsgBtn"), activo = false) { mensajesAbiertos = true }
                    DropdownMenu(expanded = mensajesAbiertos, onDismissRequest = { mensajesAbiertos = false }) {
                        co.mensajes.forEach { m ->
                            DropdownMenuItem(
                                text = { Text(m.texto) },
                                onClick = {
                                    mensajesAbiertos = false
                                    motor.convoyMandar(m.id)
                                },
                            )
                        }
                    }
                }
            }
            if (!mirando) {
                BotonMapa(Icons.Filled.Groups, stringResource(R.string.convoy), activo = convoy?.enSala == true, alTocar = alConvoy)
                BotonMapa(Icons.Filled.Search, stringResource(R.string.nav_buscar), activo = nav.waypoints.isNotEmpty()) {
                    hojaAbierta = true
                }
                BotonMapa(
                    icono = if (ajustes.voz) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                    descripcion = stringResource(if (ajustes.voz) R.string.nav_voz_apagar else R.string.nav_voz_prender),
                    activo = ajustes.voz,
                ) {
                    prefs.ponerVoz(!ajustes.voz)
                    motor.ponerVoz(!ajustes.voz)
                }
                BotonMapa(
                    icono = if (conRumbo) Icons.Filled.Navigation else Icons.Filled.Explore,
                    descripcion = stringResource(if (conRumbo) R.string.mapa_norte_arriba else R.string.mapa_con_rumbo),
                    activo = conRumbo,
                ) {
                    conRumbo = !conRumbo
                    // Como setNavMode en la web: cambiar de vista vuelve al zoom elegido.
                    zoomAMano = false
                }
            }
            if (!mirando && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val texto = textosWeb(motor, "pipOverlay")["pipOverlay"].orEmpty()
                BotonMapa(Icons.Filled.PictureInPictureAlt, texto, activo = false, alTocar = alFlotante)
            }
            // Tambien siguiendo, si el zoom es el de la mano: la ayuda del zoom dice que este boton
            // vuelve al elegido, y volver a seguir solo no lo hace.
            if ((!seguir || zoomAMano) && t?.tienePosicion == true) {
                BotonMapa(Icons.Filled.MyLocation, stringResource(R.string.mapa_recentrar), activo = false) {
                    zoomAMano = false
                    seguir = true
                }
            }
        }
        }

        if (hojaAbierta) {
            HojaDestinos(nav, motor, alReportar) { hojaAbierta = false }
        }

        paradaTocada?.let { p ->
            MenuParada(
                p,
                numero = nav.waypoints.indexOf(p.parada) + 1,
                alQuitar = {
                    val i = nav.waypoints.indexOf(p.parada)
                    if (i >= 0) motor.sacarWaypoint(i)
                    paradaTocada = null
                },
                alCerrar = { paradaTocada = null },
            )
        }

        convoy?.let { co ->
            co.tarjetas.firstOrNull { it.id == tarjetaAbierta }?.let { tarjeta ->
                DetalleConvoy(co, tarjeta, motor) { tarjetaAbierta = null }
            }
        }

        if (t != null) {
            // Sin tapar los botones: un panel ancho quedaba encima y no se los podia tocar. Con
            // los botones movidos a otro lado, ese lugar queda libre.
            val margenBotones = if (botonesMovidos) 12.dp else with(LocalDensity.current) { anchoBotones.toDp() }.coerceAtLeast(12.dp)
            Acomodable(
                ajustes.disposicion[BLOQUE_MINIHUD],
                area,
                acomodando,
                porDefecto = Modifier.align(Alignment.BottomStart).padding(start = 12.dp, top = 12.dp, bottom = 12.dp, end = margenBotones),
                movido = Modifier.widthIn(max = 420.dp),
                alCambiar = { prefs.ponerBloque(BLOQUE_MINIHUD, it) },
            ) {
                MiniHud(t, usaMillas(ajustes.unidades, t.juego), nav.resumen, nav.miniHud, nav.relojMiniHud, nav.hora12)
            }
        } else if (!mirando) {
            Surface(
                shape = MaterialTheme.shapes.large,
                color = Paleta.Superficie,
                border = BorderStroke(1.dp, Paleta.Borde),
                modifier = Modifier.align(Alignment.Center).padding(24.dp).widthIn(max = 340.dp),
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text(stringResource(R.string.mapa_sin_camion), style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.size(4.dp))
                    Text(
                        stringResource(R.string.mapa_sin_camion_ayuda),
                        style = MaterialTheme.typography.bodyMedium,
                        color = Paleta.TextoSuave,
                    )
                    Spacer(Modifier.size(12.dp))
                    Button(onClick = alConectar) { Text(stringResource(R.string.conectar)) }
                }
            }
        }

        // Al final, arriba de todo: la mayoria de las veces el companero esta atras, y abajo va el mini-HUD.
        control?.let { c ->
            convoy?.takeIf { it.enSala && it.marcas.isNotEmpty() }?.let { co ->
                ChipsConvoy(co.marcas, c, camara) { m ->
                    seguir = false
                    soltadoEn = 0L
                    c.irA(LngLat(m.lng, m.lat))
                }
            }
        }

        // La barra del modo acomodar (layoutBar en la web): que hacer, restablecer y listo.
        if (acomodando) {
            BackHandler { alAcomodado() }
            val textos = textosWeb(motor, "layoutReset", "layoutDone")
            Surface(
                shape = MaterialTheme.shapes.medium,
                color = Paleta.Superficie.copy(alpha = 0.95f),
                border = BorderStroke(1.dp, Paleta.Acento),
                modifier = Modifier.align(Alignment.Center).padding(24.dp).widthIn(max = 360.dp),
            ) {
                Column(Modifier.padding(14.dp)) {
                    Text(stringResource(R.string.acomodar_ayuda), style = MaterialTheme.typography.bodyMedium)
                    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.End) {
                        TextButton(onClick = { prefs.borrarDisposicion() }) { Text(textos["layoutReset"].orEmpty()) }
                        Spacer(Modifier.size(8.dp))
                        Button(onClick = alAcomodado) { Text(textos["layoutDone"].orEmpty()) }
                    }
                }
            }
        }
    }
}

/** Una parada tocada en el mapa y donde quedo su circulo en la pantalla, en pixeles. */
private data class ParadaTocada(val parada: WaypointNav, val x: Float, val y: Float)

/**
 * El menu de una parada tocada, pegado a su circulo. Pide un toque mas en vez de sacarla
 * de una (la web la saca al tocarla): moviendo el mapa manejando, un toque se escapa.
 */
@Composable
private fun BoxScope.MenuParada(p: ParadaTocada, numero: Int, alQuitar: () -> Unit, alCerrar: () -> Unit) {
    Box(Modifier.align(Alignment.TopStart).offset { IntOffset(p.x.roundToInt(), p.y.roundToInt()) }.size(1.dp)) {
        DropdownMenu(expanded = true, onDismissRequest = alCerrar) {
            Text(
                "$numero. ${p.parada.etiqueta ?: stringResource(R.string.nav_punto_ruta)}",
                style = MaterialTheme.typography.labelLarge,
                color = Paleta.TextoSuave,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 260.dp).padding(horizontal = 16.dp, vertical = 8.dp),
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.nav_quitar_parada)) },
                leadingIcon = { Icon(Icons.Filled.Close, null) },
                onClick = alQuitar,
            )
        }
    }
}

/** "Poco combustible", con el atajo a la mejor estacion sobre la ruta. */
@Composable
private fun SugerenciaParada(s: SugerenciaNav, alAceptar: () -> Unit, alCerrar: () -> Unit) {
    Surface(
        shape = MaterialTheme.shapes.medium,
        color = Paleta.Fondo.copy(alpha = 0.94f),
        border = BorderStroke(1.dp, Paleta.Ambar),
    ) {
        Row(Modifier.padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                s.texto,
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = alAceptar) { Text(s.boton, maxLines = 1) }
            IconButton(onClick = alCerrar) { Icon(Icons.Filled.Close, stringResource(R.string.cerrar), tint = Paleta.TextoSuave) }
        }
    }
}

/** Lo que entra en la ventana flotante: el proximo giro arriba y la velocidad abajo. */
@Composable
private fun BoxScope.ContenidoFlotante(t: Telemetria?, millas: Boolean, nav: EstadoNav) {
    nav.giro?.let { g ->
        Surface(
            color = Paleta.Fondo.copy(alpha = 0.88f),
            modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth(),
        ) {
            Row(Modifier.padding(horizontal = 6.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(iconoDe(g.maniobra), null, tint = Paleta.Acento, modifier = Modifier.size(22.dp))
                Text(
                    g.texto,
                    color = Paleta.Texto,
                    fontSize = 11.sp,
                    lineHeight = 12.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(start = 4.dp),
                )
            }
        }
    }
    if (t != null) {
        Surface(
            color = Paleta.Fondo.copy(alpha = 0.88f),
            shape = MaterialTheme.shapes.small,
            modifier = Modifier.align(Alignment.BottomStart).padding(4.dp),
        ) {
            Row(Modifier.padding(horizontal = 6.dp, vertical = 2.dp), verticalAlignment = Alignment.Bottom) {
                Text(
                    velocidadEnUnidad(t.velocidadKmh, millas).toString(),
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (t.excedido) Paleta.Rojo else Paleta.Texto,
                    style = NumerosTabulares,
                )
                nav.resumen?.llegada?.let {
                    Text(it, fontSize = 11.sp, color = Paleta.TextoSuave, modifier = Modifier.padding(start = 6.dp))
                }
            }
        }
    }
}

/**
 * Los companeros fuera de pantalla: una chapita pegada al borde, del lado en que estan, con
 * apodo y distancia (convoyRenderEdgeIndicators en convoy.js). Se rehace al mover el mapa.
 */
@Composable
private fun ChipsConvoy(marcas: List<MarcaConvoy>, control: ControlMapa, camara: Int, alTocar: (MarcaConvoy) -> Unit) {
    val ancho = control.anchoPx.toFloat()
    val alto = control.altoPx.toFloat()
    if (ancho <= 0f || alto <= 0f || camara < 0) return
    val d = LocalDensity.current
    val margen = with(d) { 30.dp.toPx() }
    // Arriba va el giro y abajo el mini-HUD, que con lo elegido en Ajustes crece.
    val margenArriba = with(d) { 110.dp.toPx() }
    val margenAbajo = with(d) { 170.dp.toPx() }
    marcas.forEach { m ->
        val p = control.aPantalla(LngLat(m.lng, m.lat))
        if (p.x in 0f..ancho && p.y in 0f..alto) return@forEach
        val cx = ancho / 2
        val cy = alto / 2
        val dx = (p.x - cx).let { if (it == 0f) 1e-6f else it }
        val dy = (p.y - cy).let { if (it == 0f) 1e-6f else it }
        val k = minOf((cx - margen) / abs(dx), (cy - if (dy > 0) margenAbajo else margenArriba) / abs(dy))
        val x = cx + dx * k
        val y = cy + dy * k
        val grados = Math.toDegrees(atan2(dy.toDouble(), dx.toDouble())).toFloat()
        key(m.id) {
            Surface(
                onClick = { alTocar(m) },
                shape = MaterialTheme.shapes.small,
                color = Paleta.Fondo.copy(alpha = 0.9f),
                border = BorderStroke(1.5.dp, colorDe(m.color)),
                modifier = Modifier.layout { medible, limites ->
                    val pieza = medible.measure(limites.copy(minWidth = 0, minHeight = 0))
                    layout(limites.maxWidth, limites.maxHeight) {
                        pieza.place(
                            (x - pieza.width / 2).toInt().coerceIn(0, (limites.maxWidth - pieza.width).coerceAtLeast(0)),
                            (y - pieza.height / 2).toInt().coerceIn(0, (limites.maxHeight - pieza.height).coerceAtLeast(0)),
                        )
                    }
                },
            ) {
                Row(Modifier.padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("➤", color = colorDe(m.color), modifier = Modifier.rotate(grados))
                    Text(
                        listOfNotNull(m.nombre, m.distancia).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(start = 4.dp).widthIn(max = 150.dp),
                    )
                }
            }
        }
    }
}

@Composable
internal fun AvisoConBoton(texto: String, boton: String, alCerrar: (() -> Unit)? = null, alTocar: () -> Unit) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f)) {
        Row(Modifier.padding(start = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                texto,
                style = MaterialTheme.typography.bodySmall,
                color = Paleta.TextoSuave,
                modifier = Modifier.weight(1f, fill = false),
            )
            TextButton(onClick = alTocar) { Text(boton) }
            if (alCerrar != null) {
                IconButton(onClick = alCerrar) { Icon(Icons.Filled.Close, stringResource(R.string.cerrar), tint = Paleta.TextoSuave) }
            }
        }
    }
}

/** La proxima parada propia (#routeStop de la web): nombre, km y llegada, y el boton de saltearla. */
@Composable
private fun ParadaDelResumen(p: ParadaNav, alSaltear: () -> Unit) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f)) {
        Row(Modifier.padding(start = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f, fill = false).padding(vertical = 4.dp)) {
                Text(p.nombre, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                p.eta?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall.merge(NumerosTabulares), color = Paleta.TextoSuave, maxLines = 1)
                }
            }
            TextButton(onClick = alSaltear) { Text(p.saltear, maxLines = 1) }
        }
    }
}

/** La proxima parada de un trabajo de bus y su hora (del juego), en rojo si ya paso. */
@Composable
private fun ParadaDeBus(p: ParadaBusNav) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f)) {
        Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                p.texto,
                style = MaterialTheme.typography.bodySmall,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            p.hora?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall.merge(NumerosTabulares),
                    color = if (p.tarde) Paleta.Rojo else Paleta.TextoSuave,
                    fontWeight = if (p.tarde) FontWeight.SemiBold else null,
                    modifier = Modifier.padding(start = 8.dp),
                )
            }
        }
    }
}

/** Un aviso que solo se cierra, como el de guardar con F5. */
@Composable
private fun AvisoCerrable(texto: String, alCerrar: () -> Unit) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f), border = BorderStroke(1.dp, Paleta.Ambar)) {
        Row(Modifier.padding(start = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(texto, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f, fill = false).padding(vertical = 6.dp))
            IconButton(onClick = alCerrar) { Icon(Icons.Filled.Close, stringResource(R.string.cerrar), tint = Paleta.TextoSuave) }
        }
    }
}

/** Las empresas a la distancia que dice el GPS del juego: un toque pone ahi un waypoint. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Adivinanzas(titulo: String, lista: List<String>, alElegir: (Int) -> Unit) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f)) {
        Column(Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
            Text(titulo, style = MaterialTheme.typography.bodySmall, color = Paleta.TextoSuave)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                lista.forEachIndexed { i, nombre ->
                    TextButton(onClick = { alElegir(i) }) { Text(nombre, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                }
            }
        }
    }
}

@Composable
private fun AvisoMapa(texto: String) {
    Surface(shape = MaterialTheme.shapes.small, color = Paleta.Fondo.copy(alpha = 0.88f)) {
        Text(
            texto,
            style = MaterialTheme.typography.bodySmall,
            color = Paleta.TextoSuave,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
        )
    }
}

@Composable
private fun BotonMapa(
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    descripcion: String,
    activo: Boolean,
    alTocar: () -> Unit,
) {
    FilledIconButton(
        onClick = alTocar,
        modifier = Modifier.size(48.dp),
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = if (activo) Paleta.Acento else Paleta.Fondo.copy(alpha = 0.85f),
            contentColor = if (activo) Paleta.Fondo else Paleta.Texto,
        ),
    ) { Icon(icono, descripcion) }
}

/**
 * Lo minimo para no tener que cambiar de pantalla mientras se maneja. Lo que no entra en un
 * renglon baja al siguiente: en un Row el ultimo dato se quedaba con el ancho que sobraba y se
 * partia letra por letra. Con la senal de limite, en un telefono de 20:9 con la pantalla
 * agrandada, "Ankunft" quedaba en una columna de una letra que tapaba medio mapa (12-11).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MiniHud(
    t: Telemetria,
    millas: Boolean,
    resumen: ResumenNav?,
    extra: List<String>,
    tituloReloj: String?,
    hora12: Boolean,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = MaterialTheme.shapes.large,
        color = Paleta.Fondo.copy(alpha = 0.88f),
        border = BorderStroke(1.dp, Paleta.Borde),
    ) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                // La velocidad y su limite van juntos aunque el resto baje.
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            velocidadEnUnidad(t.velocidadKmh, millas).toString(),
                            fontSize = 32.sp,
                            lineHeight = 34.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (t.excedido) Paleta.Rojo else Paleta.Texto,
                            style = NumerosTabulares,
                            maxLines = 1,
                            softWrap = false,
                        )
                        Text(
                            unidadVelocidad(millas),
                            style = MaterialTheme.typography.labelSmall,
                            color = Paleta.TextoSuave,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                    if (t.limiteKmh > 0) {
                        Spacer(Modifier.width(10.dp))
                        SenalLimite(velocidadEnUnidad(t.limiteKmh, millas), t.juego, chica = true)
                    }
                }
                DatoHud(stringResource(R.string.marcha), marcha(t.marcha))
                // Lo que falta sale de nuestra ruta si la hay; si no, del GPS del juego.
                val falta = resumen?.falta ?: t.rutaKm.takeIf { it > 0 }?.let { distancia(it, millas) }
                if (falta != null) DatoHud(stringResource(R.string.ruta_gps), falta)
                resumen?.llegada?.let { DatoHud(stringResource(R.string.nav_llegada), it) }
                // El dia y la hora del juego, si se eligio en Ajustes (Discord 15-12, "In-game Time").
                if (tituloReloj != null) {
                    t.relojMinutos?.let { minutos ->
                        val (dia, hora) = relojDelJuego(minutos, hora12)
                        DatoHud(tituloReloj, stringArrayResource(R.array.dias_semana)[dia] + " " + hora)
                    }
                }
            }
            // Lo que se eligio en Ajustes.
            extra.forEach { Text(it, style = MaterialTheme.typography.labelMedium, color = Paleta.TextoSuave) }
        }
    }
}

/** Un dato del MiniHud: titulo chico arriba, valor abajo, cada uno en un renglon. */
@Composable
private fun DatoHud(titulo: String, valor: String) {
    Column {
        Text(titulo, style = MaterialTheme.typography.labelSmall, color = Paleta.TextoSuave, maxLines = 1, softWrap = false)
        Text(valor, style = MaterialTheme.typography.titleMedium.merge(NumerosTabulares), maxLines = 1, softWrap = false)
    }
}

/** Lo que se ve mientras se acomoda un bloque que ahora no esta (el giro sin ruta). */
@Composable
private fun MuestraDeBloque(icono: androidx.compose.ui.graphics.vector.ImageVector) {
    Surface(shape = MaterialTheme.shapes.medium, color = Paleta.Fondo.copy(alpha = 0.88f), modifier = Modifier.fillMaxWidth()) {
        Box(Modifier.padding(16.dp), contentAlignment = Alignment.CenterStart) {
            Icon(icono, null, tint = Paleta.Acento, modifier = Modifier.size(44.dp))
        }
    }
}

/** Las claves de cada bloque en "Mover los botones" (Ajustes.disposicion). */
internal const val BLOQUE_GIRO = "giro"
internal const val BLOQUE_BOTONES = "botones"
internal const val BLOQUE_MINIHUD = "minihud"

private const val BOTONES_QUIETOS_MS = 6000L
private const val VOLVER_A_SEGUIR_MS = 10_000L
