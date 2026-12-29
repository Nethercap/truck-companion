// Pantalla de cuenta de Truck Dash.
//
// La web es publica y de codigo abierto; el servicio de cuentas no. Esto es
// solo la interfaz: todas las reglas (unicidad del nombre, enfriamiento, que
// login se puede desvincular) las decide la API, y aca se muestran sus
// respuestas. Duplicar las reglas en el navegador seria mentirle al usuario
// cuando las dos copias se desincronicen.

(function () {
  'use strict';

  // Los parametros de la URL se leen una sola vez, al arrancar: despues se
  // limpian de la barra de direcciones, asi que leerlos mas tarde devuelve
  // vacio. Es lo que dejaba el formulario sin el nombre sugerido.
  const PARAMS = new URLSearchParams(location.search);
  // Perfil publico: /account/?u=nombre (la direccion corta /u/?nombre
  // redirige aca). Es esta misma pantalla en solo lectura, sin entrar, asi
  // muestra exactamente lo mismo que ve la persona en su cuenta.
  const PERFIL = (PARAMS.get('u') || '').trim();
  // Pagina de un viaje: /account/?trip=ID (la direccion corta es /trip/?ID).
  // Los links viejos de la actividad, ?u=nombre&trip=ID, abren lo mismo.
  const VIAJE = (PARAMS.get('trip') || '').trim();
  const modoPublico = !!PERFIL && !VIAJE;

  // Vincular la PC desde el link que abre el cliente: /account/?link=CODIGO.
  // Se guarda en la sesion del navegador porque, si hay que entrar primero,
  // la vuelta de Discord o Google llega sin el parametro.
  const CLAVE_LINK = 'truckdash_link_pendiente';
  function linkPendiente() {
    try { return sessionStorage.getItem(CLAVE_LINK); } catch (e) { return null; }
  }
  function guardarLinkPendiente(codigo) {
    try {
      if (codigo) sessionStorage.setItem(CLAVE_LINK, codigo);
      else sessionStorage.removeItem(CLAVE_LINK);
    } catch (e) {}
  }
  if (PARAMS.get('link')) guardarLinkPendiente(PARAMS.get('link').trim().toUpperCase());
  let perfilPublico = null;

  // ------------------------------------------------------------------ API
  const API_POR_DEFECTO = 'https://api.trucksim-dash.com';

  function baseApi() {
    // El override por querystring solo en local. En produccion, un link como
    // /account/?api=sitio-del-atacante mostraria datos ajenos dentro de
    // nuestro dominio, que es exactamente la forma de un phishing creible.
    const local = ['localhost', '127.0.0.1', '[::1]'].indexOf(location.hostname) >= 0;
    if (local) {
      const param = PARAMS.get('api');
      if (param) return param.replace(/\/+$/, '');
    }
    return API_POR_DEFECTO;
  }

  const API = baseApi();

  async function pedir(ruta, opciones) {
    const cfg = Object.assign({ credentials: 'include' }, opciones || {});
    if (cfg.body !== undefined) {
      cfg.headers = Object.assign({ 'Content-Type': 'application/json' }, cfg.headers || {});
      cfg.body = JSON.stringify(cfg.body);
    }
    const r = await fetch(API + ruta, cfg);
    let datos = null;
    try { datos = await r.json(); } catch (e) { datos = null; }
    return { ok: r.ok, status: r.status, datos: datos || {} };
  }

  // ------------------------------------------------------------- idiomas
  // EN y ES viven aca (EN es la referencia); los demas salen de i18n.js, el
  // mismo archivo que usa la app, para no tener dos lugares con traducciones.
  const TRANSLATIONS = {
    en: {
      statsTitle: 'Your stats',
      statsTitlePublic: 'Stats',
      statsTrips: 'Trips',
      statsDelivered: 'Delivered',
      statsOnTime: 'On time',
      statsLate: 'Late',
      statsUnfinished: 'Unfinished',
      statsDistance: "Distance on jobs",
      // real_hours son horas tuyas; game_hours, del reloj del juego (corre
      // ~20 veces mas rapido). Las dos decian "al volante" y "1647 km en
      // 1 h 10" parecia un error (auditoria del 10-10).
      statsWheel: 'Played (real time)',
      statsTopSpeed: 'Top speed',
      statsDamage: 'Avg damage',
      statsEarned: 'Earned',
      statsCountries: 'Countries',
      statsLongest: 'Longest trip',
      statsModded: (n) => n + ' with a modded economy, left out of the money.',
      statsOnlyTrips: "Only driving with a job counts here. Distance driven, at the top, also has driving without one.",
      jobKindCar: "car",
      jobKindBus: "bus",
      filterKind: "Type",
      filterTruck: "Truck",
      filterCar: "Car",
      tripVehicle: "Vehicle",
      tripBus: "Bus",
      tripStops: (n) => 'Stops (' + n + ')',
      stopDeparted: (h) => 'departed ' + h,
      stopDeparts: (h) => 'departs ' + h,
      stopArrived: (h) => 'arrived ' + h,
      stopDue: (h) => 'due ' + h,
      stopLate: (d) => d + ' late',
      stopBoarding: (n) => n + ' boarded',
      stopAlighting: (n) => n + ' got off',
      statsCarJobs: "Car jobs",
      statsBusJobs: "Bus jobs",
      statsPassengers: "Passengers",
      statsStopsMade: "Stops made",
      achCar_t: "Car delivery",
      achCar_d: "Deliver a car job.",
      linkPendingTitle: "Link Truck Dash on this PC?",
      linkPendingBody: (n) => 'Truck Dash on "' + n + '" wants to save your trips to this account. Check that this code matches the one shown in Truck Dash:',
      linkSignInFirst: "Sign in to link Truck Dash on your PC. The code waits for you here.",
      tripSpeed: "Speed",
      navAchievements: "Achievements",
      achievementsTitle: "Achievements",
      recentAchTitle: "Recent achievements",
      achAll: "All achievements",
      achCount: (n, total) => n + ' of ' + total,
      achUnlocked: (d) => 'Unlocked ' + d,
      achLocked: "Locked",
      achFirst_t: "First delivery",
      achFirst_d: "Deliver your first job.",
      achDeliveries_t: (n) => n + ' deliveries',
      achDeliveries_d: (n) => 'Deliver ' + n + ' jobs.',
      achKm_t: (d) => d + ' on the road',
      achKm_d: (d) => 'Drive ' + d + ', with or without a job.',
      achLong_t: "Long haul",
      achUltraLong_t: "Across the continent",
      achLong_d: (d) => 'Deliver a job of ' + d + ' or more.',
      achCountries_t: (n) => n + ' countries',
      achCountries_d: (n) => 'Drive through ' + n + ' countries in ETS2.',
      achStates_t: (n) => n + ' states',
      achStates_d: (n) => 'Drive through ' + n + ' states in ATS.',
      achStreak_t: "Always on time",
      achStreak_d: (n) => n + ' deliveries on time in a row.',
      achClean_t: "Clean record",
      achClean_d: (n) => n + ' deliveries in a row without a fine.',
      achSpotless_t: "Not a scratch",
      achSpotless_d: (d) => 'Deliver a job of ' + d + ' or more with no damage.',
      achHeavy_t: "Heavy hauler",
      achHeavy_d: (m) => 'Deliver a load of ' + m + ' or more.',
      achFerry_t: "Sea legs",
      achFerry_d: "Take a ferry or a train during a job.",
      achPayday_t: "Big payday",
      achPayday_d: (n) => 'Earn ' + n + ' in a single delivery.',
      achBoth_t: "Both sides of the ocean",
      achBoth_d: "Deliver in ETS2 and in ATS.",
      recordsTitle: "Personal records",
      recBestPay: "Best pay",
      recBestAvg: "Best average",
      recHeaviest: "Heaviest load",
      recEfficient: "Lowest consumption",
      fuelByTruckTitle: "Fuel by truck",
      drivingNow: "Driving now",
      drivingProgress: (a, b) => a + ' of ' + b,
      drivingSince: (d) => 'since ' + d,
      tripMarkCancelled: "Mark as cancelled",
      tripMarkUnfinished: "Mark as unfinished",
      tripNoteLabel: "Note",
      tripNotePlaceholder: "Only you see this.",
      tripNoteSave: "Save note",
      estado_invalido: "That status can't be set by hand.",
      viaje_cerrado: "This trip is already closed.",
      nota_muy_larga: "The note can be up to 500 characters.",
      exportCsv: "Export CSV",
      publicLabel: "Driver profile",
      publicNotFound: "This profile does not exist or is private.",
      publicLinkLabel: "Your profile link:",
      copyLink: "Copy",
      linkCopied: "Link copied",
      activityTitle: "Activity",
      metricDistance: "Distance",
      metricTrips: "Deliveries",
      metricHours: "Hours at the wheel",
      periodWeek: "Weekly",
      periodMonth: "Monthly",
      calendarTitle: "Days on the road",
      calLess: "Less",
      calMore: "More",
      activityEmpty: "No driving in the last year yet.",
      statsFreeRoam: (d, h) => 'Free roam: ' + d + ' \u00b7 ' + h + ' at the wheel',
      topCountries: "Most visited countries",
      topStates: "Most visited states",
      topTrucks: "Most used trucks",
      topCars: "Most used cars",
      topBuses: "Most used buses",
      topLines: "Most driven lines",
      topStops: "Most visited stops",
      recMostPassengers: "Most passengers",
      fuelByCarTitle: "Fuel by car",
      fuelByBusTitle: "Fuel by bus",
      statsAvgFuel: "Avg consumption",
      drivingStarted: (r) => 'started ' + r,
      statsNet: "Net before fuel",
      tripNoteAdd: "Add a note",
      publicLinkPrivate: "Your profile is private: people who open this link can ask to follow you, and only those you accept see your trips.",
      filterSearch: "Search",
      filterSearchPh: "City, cargo, truck",
      statsTabTrucks: "Trucks",
      statsTabCars: "Cars",
      statsTabBuses: "Buses",
      topCargo: "Most hauled cargo",
      topCompanies: "Most worked companies",
      topCities: "Most visited cities",
      topRoutes: "Most repeated routes",
      totalsAll: 'all driving, with or without a job',
      navOverview: "Overview",
      navLogbook: "Logbook",
      navFollowing: 'Following',
      navMap: 'Map',
      mapTitle: "Everything you've driven",
      mapAllYears: 'All years',
      mapStats: (n, c) => n + (n === 1 ? ' trip' : ' trips') + ' · ' + c + (c === 1 ? ' city' : ' cities') + ' where you loaded or delivered',
      mapCountries: 'Countries',
      mapStates: 'States and provinces',
      mapEmpty: 'No trips with a route in this game yet. Every job you drive with Truck Dash linked shows up here.',
      mapLoading: 'Loading the map…',
      mapNoWebgl: 'Your browser cannot draw the map (WebGL is turned off).',
      mapFailed: 'The map did not load. Try again in a moment.',
      wrappedTitle: (y) => 'Your ' + y + ' on the road',
      wrappedEmpty: (y) => 'Nothing driven in ' + y + ' yet. With Truck Dash linked on your PC, every kilometer counts.',
      wrappedDriven: 'driven this year',
      wrappedEarth: (n) => '≈ ' + n + ' times around the Earth',
      wrappedHours: (d) => d + ' at the wheel',
      wrappedHoursLabel: 'At the wheel',
      wrappedDaysTitle: 'Days on the road',
      wrappedDaysDriven: 'Days driven',
      wrappedStreak: 'Longest streak',
      wrappedDaysN: (n) => n + (n === 1 ? ' day' : ' days'),
      wrappedBestDay: 'Best day',
      wrappedJobsTitle: 'Jobs',
      wrappedDeliveries: 'Deliveries',
      wrappedOnTime: 'On time',
      wrappedEarned: 'Earned',
      wrappedFirstTrip: 'First job of the year',
      wrappedMapTitle: 'Your year on the map',
      wrappedMapLink: 'Open the full map',
      wrappedCountries: (n) => n + (n === 1 ? ' country' : ' countries'),
      wrappedStates: (n) => n + (n === 1 ? ' state or province' : ' states and provinces'),
      wrappedRegions: 'Visited',
      wrappedFavTitle: 'Your favorites',
      wrappedFavCity: 'City',
      wrappedFavRoute: 'Route',
      wrappedMonthsTitle: 'Month by month',
      wrappedBestMonth: (m, d) => 'Your biggest month: ' + m + ', ' + d,
      wrappedAch: (n) => n + (n === 1 ? ' achievement unlocked' : ' achievements unlocked'),
      wrappedShare: 'Share my year',
      wrappedShareTitle: (y) => 'My ' + y + ' on the road',
      wrappedBanner: (y) => 'Your ' + y + ' on Truck Dash is ready',
      wrappedBannerBody: 'Kilometers, deliveries, your map and your records of the year, ready to share.',
      wrappedBannerBtn: 'See my year',
      followTitle: 'Follow someone',
      followPlaceholder: 'Username',
      followBtn: 'Follow',
      followSent: (n) => 'Request sent to ' + n + '. You will see their activity once they accept.',
      followAlready: (n) => 'You already follow ' + n + '.',
      followNotFound: 'Nobody with that username.',
      followTooMany: 'Too many requests today. Try again tomorrow.',
      followHint: 'Following is one-way and needs approval. When you accept a follower, they see your trips with their routes, where you are while you drive and your achievements, even if your profile is private. Your notes stay yours.',
      requestsTitle: 'Follow requests',
      accept: 'Accept',
      reject: 'Decline',
      liveTitle: 'Right now',
      liveEmpty: 'You are not following anyone yet. Follow someone by their username, or from their public profile.',
      liveDriving: 'Driving',
      liveNear: (c) => 'near ' + c,
      liveLast: (r) => 'Last drove ' + r,
      liveNever: 'No trips yet',
      feedTitle: 'Recent activity',
      feedEmpty: 'Nothing from the people you follow in the last 30 days.',
      feedDelivered: (n, r) => n + ' delivered ' + r,
      feedStarted: (n, r) => n + ' started ' + r,
      feedCancelled: (n, r) => n + ' cancelled ' + r,
      feedAchievement: (n, a) => n + ' unlocked ' + a,
      followingList: 'You follow',
      followersList: 'Your followers',
      outgoingList: 'Requests you sent',
      blockedList: 'Blocked',
      listEmpty: 'Nobody yet.',
      unfollow: 'Unfollow',
      removeFollower: 'Remove',
      block: 'Block',
      unblock: 'Unblock',
      cancelRequest: 'Cancel request',
      sureAgain: 'Sure? Click again',
      followStateFollowing: 'Following',
      followStatePending: 'Request sent',
      followsYou: 'Follows you',
      followsYouPending: (n) => n + ' wants to follow you',
      privateLocked: (n) => 'This profile is private. Follow ' + n + ' to see their trips once they accept.',
      signInToFollow: 'Sign in to follow',
      navSettings: "Settings",
      navVtc: "VTC",
      tripVtc: "Delivered for your company.",
      tripVtcNo: "It doesn't count for your company.",
      tripVtcReason: (m) => "Your company's reason: " + m,
      vtc_member_is_public: "Your profile stays public while you're in a company.",
      dashLabel: "Driver dashboard",
      welcomeBack: (n) => 'Welcome back, ' + n + '!',
      quickDistance: "Distance driven",
      quickDeliveries: "Deliveries",
      quickHours: "Played (real time)",
      quickLastSeen: "Last seen",
      quickOnTime: (n) => n + ' on time',
      quickSessions: (n) => n + ' sessions',
      recentTitle: "Recent trips",
      openLogbook: "My logbook",
      logbookTitle: "Logbook",
      logbookCount: (n) => n === 1 ? '1 trip' : n + ' trips',
      logbookNoMatch: "No trips match these filters.",
      filterGame: "Game",
      filterStatus: "Status",
      filterAll: "All",
      filterInProgress: "In progress",
      filterCancelled: "Cancelled",
      filterAbandoned: "Unfinished",
      colDate: "Date",
      colRoute: "From → To",
      colDistance: "Distance",
      colTime: "Real time",
      colPay: "Pay",
      tripDetails: 'Details',
      tripPlanned: 'Planned',
      tripGameDistance: 'In game',
      tripTruck: 'Truck',
      tripAvgSpeed: 'Avg speed',
      tripGameTime: 'Game time',
      tripRouteGaps: 'Dashed where the route was not followed: Truck Dash closed, or a jump (quick job, ferry, train).',
      tripNoRoute: 'No route was recorded for this trip.',
      tripTrimmed: 'This trip went past the storage limit, so part of its route or of the distance we tracked was not saved. The delivery, the pay and the in-game distance are complete.',
      tripAbandonedHelp: 'We stopped hearing from this job without seeing it delivered or cancelled. If you delivered it with Truck Dash closed, or loaded another save, we could not see how it ended. You can mark it as cancelled below; a delivery can only come from the game.',
      tripsTitle: 'Your trips',
      tripsEmpty: 'Nothing here yet. Link this PC to Truck Dash and your trips will show up on their own as you drive.',
      tripsEmptyDriven: 'No trips saved yet. Driving without a job counts in your totals, but it is not a trip.',
      tripsMore: 'Show more',
      tripUnnamed: 'Trip',
      tripOpen: 'driving now',
      tripOnTime: 'on time',
      tripLate: 'late',
      tripCancelled: 'cancelled',
      tripAbandoned: 'unfinished',
      tripModded: 'modded economy',
      tripTracked: (d) => 'we tracked ' + d,
      tripWheel: (h) => h + ' at the wheel (game clock)',
      tripTotalTime: (h) => h + ' in total (game clock)',
      tripAsleep: (h) => h + ' asleep',
      tripTop: (v) => 'top ' + v,
      tripFuel: 'Fuel',
      tripTolls: 'Tolls',
      tripPenalty: 'Cancellation penalty',
      tripOffered: 'Offered',
      statsPenalties: 'Cancellation penalties',
      tripFines: 'Fines',
      tripFerries: 'Ferries',
      tripDamage: 'Damage',
      tripRemove: "Delete trip",
      tripPageOpen: "Open trip page",
      tripPageCopy: "Copy link",
      tripPageImage: "Save image",
      tripPageUpdated: (r) => 'Updated ' + r,
      tripPageJob: "Job",
      tripPageFrom: "From",
      tripPageTo: "To",
      tripPageWeight: "Cargo weight",
      tripPageTracked: "Tracked",
      tripPageTimes: "Times",
      tripPageStarted: "Started",
      tripPageWheel: "At the wheel (game clock)",
      tripPageAsleep: "Asleep (game clock)",
      tripPageTotal: "Total (game clock)",
      tripPageMoney: "Money",
      tripPageConsumption: "Consumption",
      tripPageSpeedChart: "Speed along the route",
      tripPageShareTitle: "Share this trip",
      tripPageShareLabel: "Anyone with the link can see this trip",
      tripPageShareHint: "They see your username, the route and when you drove it, and where you are while the trip is in progress. Never your note. You can turn it off at any time.",
      tripPageNotFound: "This trip does not exist, or it is not shared with you.",
      tripPageId: "Trip ID",
      tripShare: 'Share',
      tripShareSaved: 'Image saved: share it wherever you like.',
      startTitle: 'Get started',
      startStep1: 'Account created',
      startStep2: 'Link Truck Dash on your PC',
      startStep2Hint: 'In Truck Dash on your PC, open "Setup & status" and click "Link account". It shows a code like ABCD-1234: type it in Settings, under Link this PC.',
      startStep2Btn: 'Enter the code',
      startStep3: 'Deliver your first job',
      startStep3Hint: 'Take a job in ETS2 or ATS with Truck Dash running. The trip shows up here, with its route, as soon as you deliver it.',
      signInWhat: 'What you get',
      signInLi1: 'Every job you drive, with its route on a map colored by speed',
      signInLi2: 'Stats for each game, records and achievements',
      signInLi3: 'Private by default. Follow friends and share a trip as an image if you want',
      tripCargo: 'Cargo',
      tripStatus: 'Status',
      tripRemoveSure: 'Remove for good?',
      loading: 'Loading...',
      offline: "Can't reach the account service right now. Try again in a minute.",
      signInTitle: 'Sign in',
      signInIntro: 'Sign in to keep your trips and your stats across devices.',
      signInDiscord: 'Continue with Discord',
      signInGoogle: 'Continue with Google',
      supportStats: 'Enjoying your stats? Truck Dash is free and made by one person.',
      teaButton: 'Buy me a cup of tea!',
      emailOr: 'or with your email',
      emailLabel: 'Email',
      emailPasswordLabel: 'Password',
      emailNewPasswordLabel: 'New password',
      emailPasswordRules: 'At least 8 characters.',
      emailSignIn: 'Sign in',
      emailCreateAccount: 'Create an account',
      emailForgot: 'Forgot your password?',
      emailBackToSignIn: 'Back to sign in',
      emailSendCode: 'Send code',
      emailCodeLabel: 'Code from the email',
      emailCreate: 'Create account',
      emailSavePassword: 'Save and sign in',
      emailResend: 'Send another code',
      emailCodeResent: 'We sent a new code.',
      emailTitleSignup: 'Create an account',
      emailTitleReset: 'Choose a new password',
      emailLinkTitle: 'Add email and password',
      mail_invalido: 'That does not look like an email address.',
      codigo_mail_invalido: 'That code is not right. Use the one from the last email.',
      codigo_mail_vencido: 'That code expired or was tried too many times. Ask for a new one.',
      contrasena_corta: 'The password needs at least 8 characters.',
      contrasena_larga: 'The password is too long: 200 characters at most.',
      credenciales_invalidas: 'Wrong email or password.',
      mail_no_enviado: 'We could not send the email right now. Try again in a few minutes, or sign in with Discord or Google.',
      emailCodeSent: (m) => 'We sent a 6-digit code to ' + m + '. It is valid for 15 minutes. If that email already has an account, the email tells you instead.',
      emailResetSent: (m) => 'If ' + m + ' has an account, we sent it a 6-digit code. It is valid for 15 minutes.',
      demasiados_intentos: (s) => 'Too many tries. Try again in ' + s + '.',
      signInFree: 'Free, like the rest of Truck Dash. We never post anything on your behalf.',
      termsLink: 'Terms of use',
      privacyLink: 'Privacy policy',
      pickUsernameTitle: 'Choose your username',
      pickUsernameIntro: 'This is the name other drivers see. You can change it later, but not often.',
      usernameLabel: 'Username',
      usernameRules: '3 to 20 characters: letters, numbers, - and _',
      save: 'Save',
      change: 'Change',
      cancel: 'Cancel',
      checking: 'Checking...',
      available: 'Available',
      loginsTitle: 'Sign-in methods',
      linked: 'Linked',
      link: 'Link',
      unlink: 'Unlink',
      privacyTitle: 'Public profile',
      privacyLabel: 'Let anyone see my profile',
      privacyHint: 'Off by default. Your trips include where you were and when.',
      sessionsTitle: 'Open sessions',
      thisDevice: 'this device',
      unknownDevice: 'Unknown device',
      signOut: 'Sign out',
      signOutAll: 'Sign out everywhere',
      signedOutAll: (n) => 'Closed ' + n + ' sessions.',
      memberSince: (f) => 'Driver since ' + f,
      savedOk: 'Saved',
      deviceTitle: 'Link this PC',
      deviceHint: 'In Truck Dash on your PC, open "Setup & status" and click "Link account": it shows a code like ABCD-1234. Type it here so your trips are saved to this account. It is not the 8-character pairing code you use for the dashboard.',
      devicePairingCode: 'That looks like the pairing code for the dashboard. Here you need the account code: in "Setup & status", click "Link account".',
      deviceCodeLabel: 'Code',
      deviceApprove: 'Link',
      deviceLinked: (n) => n + ' is now linked to your account.',
      codigo_invalido_o_vencido: 'That code is not valid, or it expired. Ask for a new one in the app.',
      codigo_ya_usado: 'That code was already used.',
      dataTitle: 'Your data',
      exportData: 'Download my data',
      exportHint: 'A JSON file with everything this account holds.',
      deleteWarning: 'Deleting removes your account and everything in it, on every device. It cannot be undone.',
      deleteAccount: 'Delete account',
      deleteForGood: 'Delete for good',
      deleteConfirmLabel: (n) => 'Type ' + n + ' to confirm',
      confirmacion_no_coincide: 'That does not match.',
      recoveryWarning: 'Steam is your only sign-in method, and Steam gives us no email. If you lose access to it, there is no way back into this account. Link a second method.',
      cooldownLeft: (n) => 'You can change your name again in ' + n + (n === 1 ? ' day.' : ' days.'),
      // Motivos que devuelve la API. La clave es la misma de un lado y del otro.
      username_required: 'Type a username.',
      username_too_short: 'Too short: at least 3 characters.',
      username_too_long: 'Too long: 20 characters at most.',
      username_bad_chars: 'Only letters, numbers, - and _ (no spaces or accents).',
      username_all_digits: 'It cannot be only numbers.',
      username_bad_edges: 'It cannot start or end with - or _',
      username_double_separator: 'No two separators in a row.',
      username_reserved: 'That name is reserved.',
      username_ocupado: 'Already taken.',
      username_en_enfriamiento: 'You changed your name recently. Try again later.',
      falta_username: 'Choose a username first.',
      no_autenticado: 'Your session expired. Sign in again.',
      es_el_unico_login: 'It is your only way in, so it cannot be removed.',
      quedaria_solo_steam: 'That would leave Steam alone, and Steam gives us no way to get you back in. Link another method first.',
      proveedor_no_vinculado: 'That method is not linked.',
      login_ya_vinculado_a_otra_cuenta: 'That account is already linked to a different Truck Dash account.',
      ya_tiene_ese_proveedor: 'You already have one of those linked.',
      cancelado: 'Sign-in cancelled.',
      expiro: 'That took too long. Try again.',
      state_invalido: 'That sign-in link is not valid. Start again from this page.',
      respuesta_incompleta: 'The provider sent an incomplete answer. Try again.',
      codigo_invalido: 'That sign-in link was already used. Try again.',
      proveedor_no_responde: 'The provider is not answering. Try again in a minute.',
      proveedor_no_configurado: 'That sign-in method is not available yet.',
      navReportsTitle: 'Navigation reports',
      navReportsHint: 'The navigation problems you reported from the app while signed in, and how each one ended. The app also tells you when one is fixed.',
      navReportStatusOpen: 'Open',
      navReportStatusFixed: 'Fixed',
      navReportStatusDuplicate: 'Already reported',
      navReportStatusWontfix: 'Reviewed, no change',
      navReportKindWrong: 'A warning was wrong (wrong side, or a turn that isn\'t there)',
      navReportKindMissing: 'A turn had no warning',
      navReportKindName: 'Wrong road name',
      navReportKindRoute: 'The route went a strange way',
      navReportKindVoice: 'The voice spoke too early, too late or twice',
      navReportKindOther: 'Something else',
      error: 'Something went wrong. Try again.'
    },
    es: {
      statsTitle: 'Tus estadisticas',
      statsTitlePublic: 'Estadisticas',
      statsTrips: 'Viajes',
      statsDelivered: 'Entregados',
      statsOnTime: 'A tiempo',
      statsLate: 'Tarde',
      statsUnfinished: 'Sin terminar',
      statsDistance: "Distancia en trabajos",
      statsWheel: 'Jugado (tiempo real)',
      statsTopSpeed: 'Maxima',
      statsDamage: 'Daño promedio',
      statsEarned: 'Ganado',
      statsCountries: 'Paises',
      statsLongest: 'Viaje mas largo',
      statsModded: (n) => n + ' con economia modeada, afuera de la plata.',
      statsOnlyTrips: "Aca solo cuenta lo manejado con un trabajo. La distancia manejada de arriba suma tambien lo manejado sin trabajo.",
      jobKindCar: "auto",
      jobKindBus: "bus",
      filterKind: "Tipo",
      filterTruck: "Camion",
      filterCar: "Auto",
      tripVehicle: "Vehiculo",
      tripBus: "Bus",
      tripStops: (n) => 'Paradas (' + n + ')',
      stopDeparted: (h) => 'salio ' + h,
      stopDeparts: (h) => 'sale ' + h,
      stopArrived: (h) => 'llego ' + h,
      stopDue: (h) => 'prevista ' + h,
      stopLate: (d) => d + ' tarde',
      stopBoarding: (n) => 'subieron ' + n,
      stopAlighting: (n) => 'bajaron ' + n,
      statsCarJobs: "Trabajos con auto",
      statsBusJobs: "Trabajos con bus",
      statsPassengers: "Pasajeros",
      statsStopsMade: "Paradas hechas",
      achCar_t: "Entrega en auto",
      achCar_d: "Entrega un trabajo con auto.",
      linkPendingTitle: "Vincular Truck Dash en esta PC?",
      linkPendingBody: (n) => 'Truck Dash en "' + n + '" quiere guardar tus viajes en esta cuenta. Verifica que este codigo sea el mismo que muestra Truck Dash:',
      linkSignInFirst: "Entra para vincular Truck Dash en tu PC. El codigo te espera aca.",
      tripSpeed: "Velocidad",
      navAchievements: "Logros",
      achievementsTitle: "Logros",
      recentAchTitle: "Ultimos logros",
      achAll: "Todos los logros",
      achCount: (n, total) => n + ' de ' + total,
      achUnlocked: (d) => 'Desbloqueado el ' + d,
      achLocked: "Bloqueado",
      achFirst_t: "Primera entrega",
      achFirst_d: "Entrega tu primer trabajo.",
      achDeliveries_t: (n) => n + ' entregas',
      achDeliveries_d: (n) => 'Entrega ' + n + ' trabajos.',
      achKm_t: (d) => d + ' de ruta',
      achKm_d: (d) => 'Maneja ' + d + ', con o sin trabajo.',
      achLong_t: "Larga distancia",
      achUltraLong_t: "De punta a punta",
      achLong_d: (d) => 'Entrega un trabajo de ' + d + ' o mas.',
      achCountries_t: (n) => n + ' paises',
      achCountries_d: (n) => 'Pasa por ' + n + ' paises en ETS2.',
      achStates_t: (n) => n + ' estados',
      achStates_d: (n) => 'Pasa por ' + n + ' estados en ATS.',
      achStreak_t: "Siempre a tiempo",
      achStreak_d: (n) => n + ' entregas seguidas a tiempo.',
      achClean_t: "Sin antecedentes",
      achClean_d: (n) => n + ' entregas seguidas sin multas.',
      achSpotless_t: "Ni un rayon",
      achSpotless_d: (d) => 'Entrega un trabajo de ' + d + ' o mas sin daño.',
      achHeavy_t: "Carga pesada",
      achHeavy_d: (m) => 'Entrega una carga de ' + m + ' o mas.',
      achFerry_t: "Marinero",
      achFerry_d: "Toma un ferry o un tren durante un trabajo.",
      achPayday_t: "Dia de cobro",
      achPayday_d: (n) => 'Gana ' + n + ' en una sola entrega.',
      achBoth_t: "De los dos lados del charco",
      achBoth_d: "Entrega en ETS2 y en ATS.",
      recordsTitle: "Records personales",
      recBestPay: "Mejor pago",
      recBestAvg: "Mejor promedio",
      recHeaviest: "Carga mas pesada",
      recEfficient: "Menor consumo",
      fuelByTruckTitle: "Consumo por camion",
      drivingNow: "Manejando ahora",
      drivingProgress: (a, b) => a + ' de ' + b,
      drivingSince: (d) => 'desde ' + d,
      tripMarkCancelled: "Marcar como cancelado",
      tripMarkUnfinished: "Marcar como sin terminar",
      tripNoteLabel: "Nota",
      tripNotePlaceholder: "Solo la ves vos.",
      tripNoteSave: "Guardar nota",
      estado_invalido: "Ese estado no se puede poner a mano.",
      viaje_cerrado: "Este viaje ya esta cerrado.",
      nota_muy_larga: "La nota puede tener hasta 500 caracteres.",
      exportCsv: "Exportar CSV",
      publicLabel: "Perfil del conductor",
      publicNotFound: "Este perfil no existe o es privado.",
      publicLinkLabel: "El link a tu perfil:",
      copyLink: "Copiar",
      linkCopied: "Link copiado",
      activityTitle: "Actividad",
      metricDistance: "Distancia",
      metricTrips: "Entregas",
      metricHours: "Horas al volante",
      periodWeek: "Por semana",
      periodMonth: "Por mes",
      calendarTitle: "Dias en la ruta",
      calLess: "Menos",
      calMore: "Mas",
      activityEmpty: "Todavia no hay manejo en el ultimo ano.",
      statsFreeRoam: (d, h) => 'Manejo libre: ' + d + ' \u00b7 ' + h + ' al volante',
      topCountries: "Paises mas visitados",
      topStates: "Estados mas visitados",
      topTrucks: "Camiones mas usados",
      topCars: "Autos mas usados",
      topBuses: "Buses mas usados",
      topLines: "Lineas mas hechas",
      topStops: "Paradas mas visitadas",
      recMostPassengers: "Mas pasajeros",
      fuelByCarTitle: "Consumo por auto",
      fuelByBusTitle: "Consumo por bus",
      statsAvgFuel: "Consumo promedio",
      drivingStarted: (r) => 'empezó ' + r,
      statsNet: "Neto sin combustible",
      tripNoteAdd: "Agregar una nota",
      publicLinkPrivate: "Tu perfil es privado: quien abra este link puede pedir seguirte, y solo los que aceptes ven tus viajes.",
      filterSearch: "Buscar",
      filterSearchPh: "Ciudad, carga, camión",
      statsTabTrucks: "Camiones",
      statsTabCars: "Autos",
      statsTabBuses: "Buses",
      topCargo: "Cargas mas llevadas",
      topCompanies: "Empresas mas trabajadas",
      topCities: "Ciudades mas visitadas",
      topRoutes: "Rutas mas repetidas",
      totalsAll: 'todo lo manejado, con o sin trabajo',
      navOverview: "Resumen",
      navLogbook: "Bitacora",
      navFollowing: 'Siguiendo',
      navMap: 'Mapa',
      mapTitle: 'Todo lo que manejaste',
      mapAllYears: 'Todos los años',
      mapStats: (n, c) => n + (n === 1 ? ' viaje' : ' viajes') + ' · ' + c + (c === 1 ? ' ciudad' : ' ciudades') + ' donde cargaste o entregaste',
      mapCountries: 'Países',
      mapStates: 'Estados y provincias',
      mapEmpty: 'Todavía no hay viajes con recorrido en este juego. Cada trabajo que manejes con Truck Dash vinculado aparece acá.',
      mapLoading: 'Cargando el mapa…',
      mapNoWebgl: 'Tu navegador no puede dibujar el mapa (WebGL está apagado).',
      mapFailed: 'El mapa no cargó. Probá de nuevo en un rato.',
      wrappedTitle: (y) => 'Tu ' + y + ' en la ruta',
      wrappedEmpty: (y) => 'Todavía no hay nada manejado en ' + y + '. Con Truck Dash vinculado en tu PC, cada kilómetro cuenta.',
      wrappedDriven: 'manejados este año',
      wrappedEarth: (n) => '≈ ' + n + ' vueltas al mundo',
      wrappedHours: (d) => d + ' al volante',
      wrappedHoursLabel: 'Al volante',
      wrappedDaysTitle: 'Días en la ruta',
      wrappedDaysDriven: 'Días manejados',
      wrappedStreak: 'Racha más larga',
      wrappedDaysN: (n) => n + (n === 1 ? ' día' : ' días'),
      wrappedBestDay: 'Mejor día',
      wrappedJobsTitle: 'Trabajos',
      wrappedDeliveries: 'Entregas',
      wrappedOnTime: 'A tiempo',
      wrappedEarned: 'Ganado',
      wrappedFirstTrip: 'Primer trabajo del año',
      wrappedMapTitle: 'Tu año en el mapa',
      wrappedMapLink: 'Abrir el mapa completo',
      wrappedCountries: (n) => n + (n === 1 ? ' país' : ' países'),
      wrappedStates: (n) => n + (n === 1 ? ' estado o provincia' : ' estados y provincias'),
      wrappedRegions: 'Recorriste',
      wrappedFavTitle: 'Tus favoritos',
      wrappedFavCity: 'Ciudad',
      wrappedFavRoute: 'Ruta',
      wrappedMonthsTitle: 'Mes a mes',
      wrappedBestMonth: (m, d) => 'Tu mejor mes: ' + m + ', ' + d,
      wrappedAch: (n) => n + (n === 1 ? ' logro desbloqueado' : ' logros desbloqueados'),
      wrappedShare: 'Compartir mi año',
      wrappedShareTitle: (y) => 'Mi ' + y + ' en la ruta',
      wrappedBanner: (y) => 'Tu ' + y + ' en Truck Dash está listo',
      wrappedBannerBody: 'Kilómetros, entregas, tu mapa y tus récords del año, listos para compartir.',
      wrappedBannerBtn: 'Ver mi año',
      followTitle: 'Seguir a alguien',
      followPlaceholder: 'Nombre de usuario',
      followBtn: 'Seguir',
      followSent: (n) => 'Solicitud enviada a ' + n + '. Vas a ver su actividad cuando la acepte.',
      followAlready: (n) => 'Ya seguís a ' + n + '.',
      followNotFound: 'No hay nadie con ese nombre de usuario.',
      followTooMany: 'Demasiadas solicitudes por hoy. Probá mañana.',
      followHint: 'Seguir es en un solo sentido y hay que aceptarlo. Cuando aceptás a alguien, ve tus viajes con su recorrido, dónde estás mientras manejás y tus logros, aunque tu perfil sea privado. Tus notas siguen siendo tuyas.',
      requestsTitle: 'Solicitudes para seguirte',
      accept: 'Aceptar',
      reject: 'Rechazar',
      liveTitle: 'Ahora',
      liveEmpty: 'Todavía no seguís a nadie. Seguí a alguien por su nombre de usuario o desde su perfil público.',
      liveDriving: 'Manejando',
      liveNear: (c) => 'cerca de ' + c,
      liveLast: (r) => 'Manejó por última vez ' + r,
      liveNever: 'Todavía sin viajes',
      feedTitle: 'Actividad reciente',
      feedEmpty: 'Nada de la gente que seguís en los últimos 30 días.',
      feedDelivered: (n, r) => n + ' entregó ' + r,
      feedStarted: (n, r) => n + ' arrancó ' + r,
      feedCancelled: (n, r) => n + ' canceló ' + r,
      feedAchievement: (n, a) => n + ' desbloqueó ' + a,
      followingList: 'Seguís a',
      followersList: 'Te siguen',
      outgoingList: 'Solicitudes que enviaste',
      blockedList: 'Bloqueados',
      listEmpty: 'Nadie todavía.',
      unfollow: 'Dejar de seguir',
      removeFollower: 'Sacar',
      block: 'Bloquear',
      unblock: 'Desbloquear',
      cancelRequest: 'Retirar solicitud',
      sureAgain: '¿Seguro? Tocá de nuevo',
      followStateFollowing: 'Siguiendo',
      followStatePending: 'Solicitud enviada',
      followsYou: 'Te sigue',
      followsYouPending: (n) => n + ' quiere seguirte',
      privateLocked: (n) => 'Este perfil es privado. Seguí a ' + n + ' para ver sus viajes cuando acepte.',
      signInToFollow: 'Entrá para seguir',
      navSettings: "Ajustes",
      navVtc: "VTC",
      tripVtc: "Entregado para tu empresa.",
      tripVtcNo: "No cuenta para tu empresa.",
      tripVtcReason: (m) => "Motivo de tu empresa: " + m,
      vtc_member_is_public: "Tu perfil es público mientras estés en una empresa.",
      dashLabel: "Panel del conductor",
      welcomeBack: (n) => 'Hola de nuevo, ' + n + '!',
      quickDistance: "Distancia manejada",
      quickDeliveries: "Entregas",
      quickHours: "Jugado (tiempo real)",
      quickLastSeen: "Ultimo lugar",
      quickOnTime: (n) => n + ' a tiempo',
      quickSessions: (n) => n + ' sesiones',
      recentTitle: "Ultimos viajes",
      openLogbook: "Mi bitacora",
      logbookTitle: "Bitacora",
      logbookCount: (n) => n === 1 ? '1 viaje' : n + ' viajes',
      logbookNoMatch: "Ningun viaje coincide con estos filtros.",
      filterGame: "Juego",
      filterStatus: "Estado",
      filterAll: "Todos",
      filterInProgress: "En curso",
      filterCancelled: "Cancelados",
      filterAbandoned: "Sin terminar",
      colDate: "Fecha",
      colRoute: "Origen → destino",
      colDistance: "Distancia",
      colTime: "Tiempo real",
      colPay: "Pago",
      tripDetails: 'Detalle',
      tripPlanned: 'Planeado',
      tripGameDistance: 'En el juego',
      tripTruck: 'Camion',
      tripAvgSpeed: 'Promedio',
      tripGameTime: 'Tiempo de juego',
      tripRouteGaps: 'Punteado donde no se siguio el recorrido: Truck Dash cerrado, o un salto (quick job, ferry, tren).',
      tripNoRoute: 'De este viaje no se guardo el recorrido.',
      tripTrimmed: 'Este viaje paso el limite de lo que se guarda, asi que falta parte del recorrido o de la distancia que rastreamos. La entrega, el pago y la distancia del juego estan completos.',
      tripAbandonedHelp: 'Dejamos de tener noticias de este trabajo sin verlo entregado ni cancelado. Si lo entregaste con Truck Dash cerrado, o cargaste otra partida, no pudimos ver cómo terminó. Abajo lo podés marcar como cancelado; una entrega solo la puede decir el juego.',
      tripsTitle: 'Tus viajes',
      tripsEmpty: 'Todavia no hay nada. Vincula esta PC a Truck Dash y tus viajes van a ir apareciendo solos mientras manejas.',
      tripsEmptyDriven: 'Todavia no hay viajes guardados. Manejar sin carga suma a tus totales, pero no es un viaje.',
      tripsMore: 'Ver mas',
      tripUnnamed: 'Viaje',
      tripOpen: 'manejando ahora',
      tripOnTime: 'a tiempo',
      tripLate: 'tarde',
      tripCancelled: 'cancelado',
      tripAbandoned: 'sin terminar',
      tripModded: 'economia modeada',
      tripTracked: (d) => 'rastreamos ' + d,
      tripWheel: (h) => h + ' al volante (reloj del juego)',
      tripTotalTime: (h) => h + ' en total (reloj del juego)',
      tripAsleep: (h) => h + ' durmiendo',
      tripTop: (v) => 'maxima ' + v,
      tripFuel: 'Combustible',
      tripTolls: 'Peajes',
      tripPenalty: 'Penalidad por cancelar',
      tripOffered: 'Ofrecido',
      statsPenalties: 'Penalidades por cancelar',
      tripFines: 'Multas',
      tripFerries: 'Ferries',
      tripDamage: 'Daño',
      tripRemove: "Borrar viaje",
      tripPageOpen: "Ver la pagina del viaje",
      tripPageCopy: "Copiar link",
      tripPageImage: "Guardar imagen",
      tripPageUpdated: (r) => 'Actualizado ' + r,
      tripPageJob: "Trabajo",
      tripPageFrom: "Desde",
      tripPageTo: "Hasta",
      tripPageWeight: "Peso de la carga",
      tripPageTracked: "Rastreado",
      tripPageTimes: "Tiempos",
      tripPageStarted: "Empezo",
      tripPageWheel: "Al volante (reloj del juego)",
      tripPageAsleep: "Durmiendo (reloj del juego)",
      tripPageTotal: "Total (reloj del juego)",
      tripPageMoney: "Plata",
      tripPageConsumption: "Consumo",
      tripPageSpeedChart: "Velocidad a lo largo del recorrido",
      tripPageShareTitle: "Compartir este viaje",
      tripPageShareLabel: "Cualquiera con el link puede ver este viaje",
      tripPageShareHint: "Ven tu nombre de usuario, el recorrido y cuando lo manejaste, y por donde vas mientras esta en curso. Tu nota, nunca. Lo podes apagar cuando quieras.",
      tripPageNotFound: "Este viaje no existe, o no esta compartido con vos.",
      tripPageId: "ID del viaje",
      tripShare: 'Compartir',
      tripShareSaved: 'Imagen guardada: compartila donde quieras.',
      startTitle: 'Primeros pasos',
      startStep1: 'Cuenta creada',
      startStep2: 'Vinculá Truck Dash en tu PC',
      startStep2Hint: 'En Truck Dash en tu PC, abrí "Configuración y estado" y tocá "Vincular cuenta". Muestra un código como ABCD-1234: escribilo en Ajustes, en Vincular esta PC.',
      startStep2Btn: 'Escribir el código',
      startStep3: 'Entregá tu primer trabajo',
      startStep3Hint: 'Tomá un trabajo en ETS2 o ATS con Truck Dash abierto. El viaje aparece acá, con su recorrido, apenas lo entregás.',
      signInWhat: 'Qué ganás',
      signInLi1: 'Cada trabajo que manejás, con su recorrido en un mapa coloreado por velocidad',
      signInLi2: 'Estadísticas por juego, récords y logros',
      signInLi3: 'Privada por defecto. Si querés, seguís a tus amigos y compartís un viaje como imagen',
      tripCargo: 'Carga',
      tripStatus: 'Estado',
      tripRemoveSure: '¿Borrar para siempre?',
      loading: 'Cargando...',
      offline: 'No se puede contactar al servicio de cuentas. Proba de nuevo en un minuto.',
      signInTitle: 'Entrar',
      signInIntro: 'Entra para conservar tus viajes y tus estadisticas en todos tus dispositivos.',
      signInDiscord: 'Continuar con Discord',
      signInGoogle: 'Continuar con Google',
      supportStats: '¿Te gustan tus estadísticas? Truck Dash es gratis y lo hace una sola persona.',
      teaButton: '¡Invitame un tecito!',
      emailOr: 'o con tu mail',
      emailLabel: 'Mail',
      emailPasswordLabel: 'Contraseña',
      emailNewPasswordLabel: 'Contraseña nueva',
      emailPasswordRules: 'Al menos 8 caracteres.',
      emailSignIn: 'Entrar',
      emailCreateAccount: 'Crear una cuenta',
      emailForgot: '¿Olvidaste tu contraseña?',
      emailBackToSignIn: 'Volver a entrar',
      emailSendCode: 'Mandar código',
      emailCodeLabel: 'Código del mail',
      emailCreate: 'Crear cuenta',
      emailSavePassword: 'Guardar y entrar',
      emailResend: 'Mandar otro código',
      emailCodeResent: 'Te mandamos un código nuevo.',
      emailTitleSignup: 'Crear una cuenta',
      emailTitleReset: 'Elegir una contraseña nueva',
      emailLinkTitle: 'Agregar mail y contraseña',
      mail_invalido: 'Eso no parece un mail.',
      codigo_mail_invalido: 'Ese código no es. Usá el del último mail.',
      codigo_mail_vencido: 'Ese código venció o se probó demasiadas veces. Pedí uno nuevo.',
      contrasena_corta: 'La contraseña necesita al menos 8 caracteres.',
      contrasena_larga: 'La contraseña es demasiado larga: 200 caracteres como máximo.',
      credenciales_invalidas: 'Mail o contraseña incorrectos.',
      mail_no_enviado: 'No pudimos mandar el mail ahora. Probá de nuevo en unos minutos, o entrá con Discord o Google.',
      emailCodeSent: (m) => 'Te mandamos un código de 6 cifras a ' + m + '. Vale 15 minutos. Si ese mail ya tiene cuenta, el mail te lo dice.',
      emailResetSent: (m) => 'Si ' + m + ' tiene cuenta, le mandamos un código de 6 cifras. Vale 15 minutos.',
      demasiados_intentos: (s) => 'Demasiados intentos. Probá de nuevo en ' + s + '.',
      signInFree: 'Gratis, como todo Truck Dash. Nunca publicamos nada en tu nombre.',
      termsLink: 'Términos de uso',
      privacyLink: 'Política de privacidad',
      pickUsernameTitle: 'Elegi tu nombre de usuario',
      pickUsernameIntro: 'Es el nombre que ven los demas. Se puede cambiar, pero no seguido.',
      usernameLabel: 'Nombre de usuario',
      usernameRules: 'De 3 a 20 caracteres: letras, numeros, - y _',
      save: 'Guardar',
      change: 'Cambiar',
      cancel: 'Cancelar',
      checking: 'Verificando...',
      available: 'Disponible',
      loginsTitle: 'Formas de entrar',
      linked: 'Vinculada',
      link: 'Vincular',
      unlink: 'Desvincular',
      privacyTitle: 'Perfil publico',
      privacyLabel: 'Que cualquiera pueda ver mi perfil',
      privacyHint: 'Apagado por defecto. Tus viajes incluyen donde estuviste y cuando.',
      sessionsTitle: 'Sesiones abiertas',
      thisDevice: 'este dispositivo',
      unknownDevice: 'Dispositivo desconocido',
      signOut: 'Cerrar sesion',
      signOutAll: 'Cerrar sesion en todos lados',
      signedOutAll: (n) => 'Se cerraron ' + n + ' sesiones.',
      memberSince: (f) => 'Camionero desde ' + f,
      savedOk: 'Guardado',
      deviceTitle: 'Vincular esta PC',
      deviceHint: 'En Truck Dash en tu PC, abrí "Configuración y estado" y tocá "Vincular cuenta": muestra un código como ABCD-1234. Escribilo acá para que tus viajes queden en esta cuenta. No es el código de 8 caracteres con el que conectás el tablero.',
      devicePairingCode: 'Ese parece el código para conectar el tablero. Acá va el de la cuenta: en "Configuración y estado", tocá "Vincular cuenta".',
      deviceCodeLabel: 'Codigo',
      deviceApprove: 'Vincular',
      deviceLinked: (n) => n + ' quedo vinculada a tu cuenta.',
      codigo_invalido_o_vencido: 'Ese codigo no es valido, o se vencio. Pedi uno nuevo en la aplicacion.',
      codigo_ya_usado: 'Ese codigo ya se uso.',
      dataTitle: 'Tus datos',
      exportData: 'Descargar mis datos',
      exportHint: 'Un archivo JSON con todo lo que guarda esta cuenta.',
      deleteWarning: 'Borrar elimina tu cuenta y todo lo que tiene adentro, en todos los dispositivos. No se puede deshacer.',
      deleteAccount: 'Borrar la cuenta',
      deleteForGood: 'Borrar definitivamente',
      deleteConfirmLabel: (n) => 'Escribi ' + n + ' para confirmar',
      confirmacion_no_coincide: 'No coincide.',
      recoveryWarning: 'Steam es tu unica forma de entrar, y Steam no nos da ningun mail. Si perdes el acceso, no hay manera de volver a esta cuenta. Vincula una segunda forma.',
      cooldownLeft: (n) => 'Vas a poder cambiarlo de nuevo en ' + n + (n === 1 ? ' dia.' : ' dias.'),
      username_required: 'Escribi un nombre.',
      username_too_short: 'Muy corto: minimo 3 caracteres.',
      username_too_long: 'Muy largo: maximo 20 caracteres.',
      username_bad_chars: 'Solo letras, numeros, - y _ (sin espacios ni acentos).',
      username_all_digits: 'No puede ser solo numeros.',
      username_bad_edges: 'No puede empezar ni terminar con - o _',
      username_double_separator: 'No puede llevar dos separadores seguidos.',
      username_reserved: 'Ese nombre esta reservado.',
      username_ocupado: 'Ya esta tomado.',
      username_en_enfriamiento: 'Lo cambiaste hace poco. Proba mas adelante.',
      falta_username: 'Primero elegi un nombre de usuario.',
      no_autenticado: 'Se venció tu sesion. Entra de nuevo.',
      es_el_unico_login: 'Es tu unica forma de entrar, asi que no se puede sacar.',
      quedaria_solo_steam: 'Quedaria solo Steam, que no nos da forma de devolverte el acceso. Vincula otra antes.',
      proveedor_no_vinculado: 'Esa forma no esta vinculada.',
      login_ya_vinculado_a_otra_cuenta: 'Esa cuenta ya esta vinculada a otra cuenta de Truck Dash.',
      ya_tiene_ese_proveedor: 'Ya tenes una vinculada de ese tipo.',
      cancelado: 'Cancelaste el inicio de sesion.',
      expiro: 'Tardo demasiado. Proba de nuevo.',
      state_invalido: 'Ese link de inicio de sesion no es valido. Empeza de nuevo desde esta pagina.',
      respuesta_incompleta: 'El proveedor mando una respuesta incompleta. Proba de nuevo.',
      codigo_invalido: 'Ese link de inicio de sesion ya se uso. Proba de nuevo.',
      proveedor_no_responde: 'El proveedor no responde. Proba en un minuto.',
      proveedor_no_configurado: 'Esa forma de entrar todavia no esta disponible.',
      navReportsTitle: 'Reportes de navegación',
      navReportsHint: 'Los problemas de navegación que reportaste desde la app con la sesión iniciada, y en qué quedó cada uno. La app también te avisa cuando se arregla uno.',
      navReportStatusOpen: 'Abierto',
      navReportStatusFixed: 'Arreglado',
      navReportStatusDuplicate: 'Ya reportado',
      navReportStatusWontfix: 'Revisado, sin cambios',
      navReportKindWrong: 'Un aviso estuvo mal (para el lado equivocado, o un giro que no existe)',
      navReportKindMissing: 'Un giro no tuvo aviso',
      navReportKindName: 'Nombre de ruta equivocado',
      navReportKindRoute: 'La ruta fue por un lado raro',
      navReportKindVoice: 'La voz habló muy temprano, muy tarde o dos veces',
      navReportKindOther: 'Otra cosa',
      error: 'Algo salio mal. Proba de nuevo.'
    }
  };

  if (typeof TRANSLATIONS_EXTRA !== 'undefined') {
    // Solo las claves de esta pantalla: i18n.js es compartido con la app.
    Object.keys(TRANSLATIONS_EXTRA).forEach((lang) => {
      const origen = TRANSLATIONS_EXTRA[lang];
      const destino = TRANSLATIONS[lang] || (TRANSLATIONS[lang] = {});
      Object.keys(TRANSLATIONS.en).forEach((clave) => {
        if (origen[clave] !== undefined) destino[clave] = origen[clave];
      });
    });
  }

  const LANG_KEY = 'truckdash_lang';  // la misma que la app, para que se respete
  const NOMBRES_IDIOMA = {
    en: 'English', es: 'Español', de: 'Deutsch', fr: 'Français',
    pt: 'Português', pl: 'Polski', tr: 'Türkçe', ru: 'Русский'
  };

  function detectarIdioma() {
    // Ingles por defecto, a proposito, y NO el idioma del navegador: es el
    // idioma del producto y la referencia de todas las traducciones. Lo unico
    // que lo cambia es haber elegido uno a mano, aca o en la app (las dos
    // guardan en la misma clave), porque eso si es una decision de la persona.
    try {
      const guardado = localStorage.getItem(LANG_KEY);
      if (guardado && TRANSLATIONS[guardado]) return guardado;
    } catch (e) {}
    return 'en';
  }

  let idioma = detectarIdioma();

  function t(clave) {
    const dic = TRANSLATIONS[idioma] || TRANSLATIONS.en;
    const valor = dic[clave] !== undefined ? dic[clave] : TRANSLATIONS.en[clave];
    if (valor === undefined) return clave;
    return typeof valor === 'function' ? valor.apply(null, [].slice.call(arguments, 1)) : valor;
  }

  function aplicarIdioma() {
    document.documentElement.lang = idioma;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
  }

  // ------------------------------------------------------------------ UI
  const $ = (id) => document.getElementById(id);

  function avisar(texto, tipo) {
    const div = document.createElement('div');
    div.className = 'toast ' + (tipo || '');
    div.textContent = texto;
    $('toastContainer').appendChild(div);
    requestAnimationFrame(() => div.classList.add('show'));
    setTimeout(() => {
      div.classList.remove('show');
      setTimeout(() => div.remove(), 300);
    }, 3500);
  }

  function mostrarVista(cual) {
    ['viewSignIn', 'viewUsername', 'viewAccount', 'viewTrip'].forEach((v) => {
      $(v).hidden = v !== cual;
    });
    $('loading').hidden = true;
    $('main').hidden = false;
  }

  function fecha(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString(idioma, { year: 'numeric', month: 'long' });
    } catch (e) { return iso.slice(0, 10); }
  }

  function fechaHora(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString(idioma); } catch (e) { return iso; }
  }

  // ------------------------------------------------------------- estado
  let usuario = null;

  const PROVEEDORES = ['discord', 'google', 'steam', 'email'];
  const NOMBRE_PROVEEDOR = { discord: 'Discord', google: 'Google', steam: 'Steam', email: 'Email' };
  // Lo dice la API (/auth/providers), no esta escrito aca: asi encender un
  // proveedor nuevo es cambiar una variable en el servidor, sin desplegar la
  // web, y nunca se ofrece un boton que termina en "no configurado". Los que
  // faltan igual se listan en la cuenta, para que se vea que la cuenta es una
  // sola y que mas adelante se pueden sumar.
  let disponibles = [];

  const LOGOS = {
    discord: '<svg viewBox="0 0 127 96" aria-hidden="true"><path fill="currentColor" d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0a105.89 105.89 0 0 0-26.25 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15ZM42.45 65.69C36.18 65.69 31 60 31 53s5-12.74 11.43-12.74S54 46 53.89 53s-5.05 12.69-11.44 12.69Zm42.24 0C78.41 65.69 73.25 60 73.25 53s5-12.74 11.44-12.74S96.23 46 96.12 53s-5.04 12.69-11.43 12.69Z"/></svg>',
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
  };

  function pintarBotonesDeEntrada() {
    const caja = $('signInButtons');
    caja.innerHTML = '';
    // El mail no es un boton: tiene su formulario (ver login con mail).
    disponibles.filter((p) => p !== 'email').forEach((p) => {
      const b = document.createElement('button');
      b.className = 'btn proveedor ' + p;
      b.innerHTML = (LOGOS[p] || '') + '<span></span>';
      // El texto por textContent y no dentro del innerHTML de arriba: es una
      // traduccion y podria traer caracteres que rompan el markup.
      b.querySelector('span').textContent = t('signIn' + p.charAt(0).toUpperCase() + p.slice(1));
      b.addEventListener('click', () => irAProveedor(p));
      caja.appendChild(b);
    });
    const conMail = disponibles.indexOf('email') >= 0;
    $('emailForm').hidden = !conMail;
    $('signInOr').hidden = !conMail || !caja.children.length;
    pintarMail();
  }

  // ------------------------------------------------------ login con mail
  // Un formulario, tres modos: entrar (mail y contrasena), crear cuenta y
  // contrasena nueva; los dos ultimos en dos pasos, con un codigo por mail.
  // La API nunca dice si un mail tiene cuenta, y los textos tampoco: "te
  // mandamos un codigo" vale para los dos casos.
  const mail = { modo: 'login', paso: 'mail', vinculando: false };
  let sugeridoMail = '';

  function pintarMail() {
    const conCodigo = mail.modo !== 'login';
    const paso2 = conCodigo && mail.paso === 'codigo';
    const titulo = mail.vinculando ? t('emailLinkTitle')
      : mail.modo === 'signup' ? t('emailTitleSignup')
      : mail.modo === 'reset' ? t('emailTitleReset') : '';
    $('emailTitle').textContent = titulo;
    $('emailTitle').hidden = !titulo;
    $('viewSignIn').classList.toggle('vinculando-mail', mail.vinculando);
    $('emailInput').readOnly = paso2;
    $('emailCodeRow').hidden = !paso2;
    $('emailPasswordRow').hidden = conCodigo && !paso2;
    $('emailPasswordLabel').textContent = t(mail.modo === 'reset' ? 'emailNewPasswordLabel' : 'emailPasswordLabel');
    $('emailPasswordInput').autocomplete = mail.modo === 'login' ? 'current-password' : 'new-password';
    $('emailPasswordRules').hidden = mail.modo === 'login';
    $('btnEmail').textContent = t(!conCodigo ? 'emailSignIn' : !paso2 ? 'emailSendCode'
      : mail.modo === 'signup' ? 'emailCreate' : 'emailSavePassword');
    $('emailToSignup').hidden = mail.modo !== 'login';
    $('emailToReset').hidden = mail.modo !== 'login';
    $('emailResend').hidden = !paso2;
    $('emailToLogin').hidden = mail.modo === 'login' || mail.vinculando;
    $('emailCancelLink').hidden = !mail.vinculando;
  }

  function pistaMail(texto, clase) {
    const h = $('emailHint');
    h.textContent = texto;
    h.className = 'hint' + (clase ? ' ' + clase : '');
  }

  function cambiarModoMail(modo) {
    mail.modo = modo;
    mail.paso = 'mail';
    $('emailCodeInput').value = '';
    $('emailPasswordInput').value = '';
    pistaMail('');
    pintarMail();
  }

  // Desde Ajustes: agregarle mail y contrasena a la cuenta abierta. La API
  // vincula en vez de crear otra cuenta porque hay sesion (como con Google).
  function abrirMail(modo, vinculando) {
    mail.vinculando = !!vinculando;
    cambiarModoMail(modo);
    if (vinculando) {
      $('emailInput').value = '';
      mostrarVista('viewSignIn');
    }
    $('emailInput').focus();
  }

  function esperaLegible(segundos) {
    const s = Math.max(1, Math.round(segundos || 60));
    return s >= 120 ? Math.ceil(s / 60) + ' min' : s + ' s';
  }

  function errorDeMail(r) {
    if (r.status === 429) return t('demasiados_intentos', esperaLegible(r.datos.reintentar_en));
    return t((r.datos && r.datos.error) || 'error');
  }

  async function pedirCodigoMail() {
    const r = await pedir('/auth/email/code', { method: 'POST', body: {
      email: $('emailInput').value.trim(), purpose: mail.modo, lang: idioma } });
    if (!r.ok) { pistaMail(errorDeMail(r), 'bad'); return false; }
    return true;
  }

  async function enviarMail(evento) {
    evento.preventDefault();
    const boton = $('btnEmail');
    const email = $('emailInput').value.trim();
    boton.disabled = true;
    try {
      if (mail.modo === 'login') {
        const r = await pedir('/auth/email/login', { method: 'POST', body: {
          email: email, password: $('emailPasswordInput').value } });
        if (!r.ok) { pistaMail(errorDeMail(r), 'bad'); return; }
        cambiarModoMail('login');
        await cargar();
        return;
      }
      if (mail.paso === 'mail') {
        if (!(await pedirCodigoMail())) return;
        mail.paso = 'codigo';
        pintarMail();
        pistaMail(t(mail.modo === 'signup' ? 'emailCodeSent' : 'emailResetSent', email));
        $('emailCodeInput').focus();
        return;
      }
      const ruta = mail.modo === 'signup' ? '/auth/email/signup' : '/auth/email/reset';
      const r = await pedir(ruta, { method: 'POST', body: { email: email,
        code: $('emailCodeInput').value.trim(), password: $('emailPasswordInput').value } });
      if (!r.ok) { pistaMail(errorDeMail(r), 'bad'); return; }
      if (r.datos.vinculado) avisar(t('savedOk'), 'ok');
      // Alta nueva: la pantalla de elegir nombre arranca con uno libre,
      // sacado del mail, igual que con Discord.
      sugeridoMail = r.datos.sugerido || '';
      mail.vinculando = false;
      cambiarModoMail('login');
      await cargar();
    } finally {
      boton.disabled = false;
    }
  }

  async function reenviarCodigoMail() {
    if (await pedirCodigoMail()) pistaMail(t('emailCodeResent'), 'ok');
  }

  function cancelarVinculoMail() {
    mail.vinculando = false;
    cambiarModoMail('login');
    cargar();
  }

  function irAProveedor(proveedor) {
    location.href = API + '/auth/' + proveedor + '/start?next=' +
      encodeURIComponent(location.pathname);
  }

  // --------------------------------------------------------- nombre
  let ultimaConsulta = 0;
  let temporizador = null;

  function pintarHint(texto, clase) {
    const hint = $('usernameHint');
    hint.textContent = texto;
    hint.className = 'hint' + (clase ? ' ' + clase : '');
  }

  async function consultarDisponibilidad(nombre) {
    const mio = ++ultimaConsulta;
    pintarHint(t('checking'));
    const { ok, datos } = await pedir('/user/check-username?u=' + encodeURIComponent(nombre));
    // Llega una respuesta vieja despues de una nueva: se descarta, o el cartel
    // terminaria hablando de un nombre que ya no esta escrito.
    if (mio !== ultimaConsulta) return;
    if (!ok) { pintarHint(t('error'), 'bad'); return false; }
    if (datos.error) { pintarHint(t(datos.error), 'bad'); return false; }
    if (!datos.disponible) { pintarHint(t('username_ocupado'), 'bad'); return false; }
    pintarHint(t('available'), 'ok');
    return true;
  }

  function alEscribirNombre() {
    const valor = $('usernameInput').value.trim();
    clearTimeout(temporizador);
    if (!valor) { pintarHint(''); return; }
    temporizador = setTimeout(() => consultarDisponibilidad(valor), 350);
  }

  async function guardarNombre(evento) {
    evento.preventDefault();
    const valor = $('usernameInput').value.trim();
    const boton = $('btnSaveUsername');
    boton.disabled = true;
    const { ok, datos } = await pedir('/user/username', { method: 'POST', body: { username: valor } });
    boton.disabled = false;
    if (!ok) {
      // El enfriamiento viene con los dias que faltan: decir "proba mas
      // adelante" sin decir cuanto obliga a probar de nuevo a ciegas.
      const motivo = (datos.error === 'username_en_enfriamiento' && datos.dias_restantes)
        ? t('cooldownLeft', datos.dias_restantes)
        : t(datos.error || 'error');
      pintarHint(motivo, 'bad');
      return;
    }
    avisar(t('savedOk'), 'ok');
    await cargar();
  }

  // --------------------------------------------------------- render
  function pintarLogins() {
    const lista = $('loginsList');
    lista.innerHTML = '';
    PROVEEDORES.forEach((p) => {
      const vinculado = usuario.logins.indexOf(p) >= 0;
      const li = document.createElement('li');
      const nombre = document.createElement('span');
      nombre.textContent = NOMBRE_PROVEEDOR[p];
      li.appendChild(nombre);

      if (vinculado) {
        const boton = document.createElement('button');
        boton.className = 'btn link';
        boton.textContent = t('unlink');
        // Con un solo login no se ofrece sacarlo: la API lo rechaza igual, y
        // ofrecer algo que siempre falla es peor que no ofrecerlo.
        boton.disabled = usuario.logins.length < 2;
        boton.addEventListener('click', () => desvincular(p));
        li.appendChild(boton);
      } else if (disponibles.indexOf(p) >= 0) {
        const boton = document.createElement('button');
        boton.className = 'btn link';
        boton.textContent = t('link');
        boton.addEventListener('click', () => (p === 'email' ? abrirMail('signup', true) : irAProveedor(p)));
        li.appendChild(boton);
      } else {
        const proximamente = document.createElement('span');
        proximamente.className = 'muted small';
        proximamente.textContent = '—';
        li.appendChild(proximamente);
      }
      lista.appendChild(li);
    });
  }

  async function desvincular(proveedor) {
    const { ok, datos } = await pedir('/user/login/' + proveedor, { method: 'DELETE' });
    if (!ok) { avisar(t(datos.error || 'error'), 'bad'); return; }
    avisar(t('savedOk'), 'ok');
    await cargar();
  }

  async function pintarSesiones() {
    const { ok, datos } = await pedir('/user/sesiones');
    if (!ok) return;
    const lista = $('sessionsList');
    lista.innerHTML = '';
    (datos.sesiones || []).forEach((s) => {
      const li = document.createElement('li');
      const izq = document.createElement('div');
      const nombre = document.createElement('div');
      nombre.textContent = s.dispositivo || t('unknownDevice');
      izq.appendChild(nombre);
      const cuando = document.createElement('div');
      cuando.className = 'when';
      cuando.textContent = fechaHora(s.creada);
      izq.appendChild(cuando);
      li.appendChild(izq);
      if (s.actual) {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = t('thisDevice');
        li.appendChild(tag);
      }
      lista.appendChild(li);
    });
  }

  function pintarTitulo(titulo) {
    $('userTitle').textContent = titulo || '';
    $('userTitle').hidden = !titulo;
  }

  function pintarCuenta() {
    $('displayName').textContent = t('welcomeBack', usuario.username || '');
    pintarTitulo(usuario.title);
    $('currentUsername').textContent = usuario.username || '';
    $('memberSince').textContent = t('memberSince', fecha(usuario.creado));
    if (usuario.avatar_url) {
      $('avatar').src = usuario.avatar_url;
      $('avatar').hidden = false;
    } else {
      $('avatar').hidden = true;
    }
    $('recoveryWarning').hidden = usuario.puede_recuperarse;
    $('recoveryWarning').textContent = t('recoveryWarning');
    $('publicToggle').checked = !!usuario.is_public;
    pintarLinkPublico();
    mostrarVinculoPendiente();
    pintarLogins();
    pintarSesiones();
    mostrarViajes();
    mostrarConfirmacionDeBorrado(false);
    mostrarVista('viewAccount');
  }

  async function cambiarPrivacidad() {
    const valor = $('publicToggle').checked;
    const { ok, datos } = await pedir('/user/privacidad', { method: 'PATCH', body: { is_public: valor } });
    if (!ok) {
      $('publicToggle').checked = !valor;  // revertir: no se guardo
      avisar(t(datos.error || 'error'), 'bad');
      return;
    }
    avisar(t('savedOk'), 'ok');
    usuario.is_public = datos.is_public;
    pintarLinkPublico();
  }

  function linkPublico() {
    return location.origin + '/u/?' + encodeURIComponent(usuario.username || '');
  }

  function pintarLinkPublico() {
    // Tambien con el perfil privado: el link sirve para que te pidan seguirte.
    const visible = !!(usuario && usuario.username);
    $('publicLink').hidden = !visible;
    $('publicLinkHint').hidden = !visible || !!usuario.is_public;
    if (visible) {
      $('publicLinkUrl').href = linkPublico();
      $('publicLinkUrl').textContent = linkPublico().replace(/^https?:\/\//, '');
    }
  }

  async function cerrarSesion() {
    await pedir('/auth/logout', { method: 'POST' });
    usuario = null;
    olvidarViajes();
    mostrarVista('viewSignIn');
  }

  async function cerrarTodas() {
    const { ok, datos } = await pedir('/auth/logout-all', { method: 'POST' });
    if (!ok) { avisar(t(datos.error || 'error'), 'bad'); return; }
    avisar(t('signedOutAll', datos.cerradas || 0), 'ok');
    usuario = null;
    olvidarViajes();
    mostrarVista('viewSignIn');
  }

  // ------------------------------------------- vincular desde el link
  // El link del cliente trae el codigo, pero NO vincula solo: si lo hiciera,
  // alguien podria arrancar una vinculacion en su PC, mandarte el link y
  // quedarse con un token de tu cuenta con que lo abras. Se muestra el
  // nombre de la PC y el codigo, para compararlo con el de Truck Dash, y se
  // pide confirmar.
  let vinculoMostrado = null;

  async function mostrarVinculoPendiente() {
    const codigo = linkPendiente();
    const tarjeta = $('cardLinkPending');
    if (!codigo) { tarjeta.hidden = true; return; }
    if (vinculoMostrado === codigo && !tarjeta.hidden) return;
    vinculoMostrado = codigo;
    const previo = await pedir('/user/device/' + encodeURIComponent(codigo));
    if (!previo.ok) {
      // Vencido o ya usado: se dice y se olvida, no queda dando vueltas.
      guardarLinkPendiente(null);
      tarjeta.hidden = true;
      avisar(t(previo.datos.error || 'error'), 'bad');
      return;
    }
    $('linkPendingBody').textContent = t('linkPendingBody', previo.datos.device_name || 'Truck Dash');
    $('linkPendingCode').textContent = codigo;
    $('linkPendingHint').textContent = '';
    tarjeta.hidden = false;
    const quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    tarjeta.scrollIntoView({ block: 'start', behavior: quieto ? 'auto' : 'smooth' });
  }

  async function aprobarVinculoPendiente() {
    const codigo = linkPendiente();
    if (!codigo) return;
    const boton = $('btnLinkApprove');
    boton.disabled = true;
    const previo = await pedir('/user/device/' + encodeURIComponent(codigo));
    const { ok, datos } = await pedir('/user/device/approve', { method: 'POST', body: { code: codigo } });
    boton.disabled = false;
    if (!ok) {
      $('linkPendingHint').textContent = t(datos.error || 'error');
      $('linkPendingHint').className = 'hint bad';
      return;
    }
    guardarLinkPendiente(null);
    $('cardLinkPending').hidden = true;
    avisar(t('deviceLinked', (previo.ok && previo.datos.device_name) || 'Truck Dash'), 'ok');
    pintarSesiones();
  }

  function cancelarVinculoPendiente() {
    guardarLinkPendiente(null);
    $('cardLinkPending').hidden = true;
  }

  async function vincularDispositivo(evento) {
    evento.preventDefault();
    const code = $('deviceInput').value.trim();
    if (!code) return;
    const hint = $('deviceHintMsg');
    const boton = $('btnDeviceApprove');
    // El cliente muestra dos codigos y es facil pegar el que no es: el de
    // conectar el tablero usa letras que el de la cuenta nunca tiene (B, I,
    // O, S, 0, 1, 2...; ver devices.ALFABETO en la API). Se dice cual falta
    // en vez del "no vale o vencio" de siempre.
    const limpio = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (limpio.length === 8 && /[^ACDEFHJKLMNPQRTVWXY3-9]/.test(limpio)) {
      hint.textContent = t('devicePairingCode');
      hint.className = 'hint bad';
      return;
    }
    boton.disabled = true;

    // Primero se mira QUE se esta por vincular. Aprobar a ciegas un codigo
    // que alguien te dicto por telefono es como aprobarlo sin leerlo.
    const previo = await pedir('/user/device/' + encodeURIComponent(code));
    if (!previo.ok) {
      boton.disabled = false;
      hint.textContent = t(previo.datos.error || 'error');
      hint.className = 'hint bad';
      return;
    }

    const { ok, datos } = await pedir('/user/device/approve', {
      method: 'POST', body: { code }
    });
    boton.disabled = false;
    if (!ok) {
      hint.textContent = t(datos.error || 'error');
      hint.className = 'hint bad';
      return;
    }
    hint.textContent = '';
    $('deviceInput').value = '';
    avisar(t('deviceLinked', previo.datos.device_name || 'Truck Dash'), 'ok');
    pintarSesiones();
  }

  async function exportarDatos() {
    const { ok, datos } = await pedir('/user/export');
    if (!ok) { avisar(t(datos.error || 'error'), 'bad'); return; }
    // Se arma y descarga en el navegador: el archivo nunca pasa por otro lado.
    // Sin sangria: trae el recorrido de cada viaje, y con sangria cada
    // coordenada ocupa su propia linea y el archivo pesa varias veces mas.
    const blob = new Blob([JSON.stringify(datos)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'truckdash-' + (usuario.username || 'cuenta') + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function nombreDeConfirmacion() {
    // Sin nombre elegido no hay nada que escribir, asi que se pide DELETE.
    return usuario && usuario.username ? usuario.username : 'DELETE';
  }

  function mostrarConfirmacionDeBorrado(mostrar) {
    $('deleteConfirm').hidden = !mostrar;
    $('btnDelete').hidden = mostrar;
    if (mostrar) {
      $('deleteConfirmLabel').textContent = t('deleteConfirmLabel', nombreDeConfirmacion());
      $('deleteInput').value = '';
      $('deleteHint').textContent = '';
      $('deleteInput').focus();
    }
  }

  async function borrarCuenta() {
    const { ok, datos } = await pedir('/user/account', {
      method: 'DELETE', body: { confirmacion: $('deleteInput').value.trim() }
    });
    if (!ok) {
      $('deleteHint').textContent = t(datos.error || 'error');
      $('deleteHint').className = 'hint bad';
      return;
    }
    usuario = null;
    mostrarConfirmacionDeBorrado(false);
    mostrarVista('viewSignIn');
  }

  function pedirNombre(sugerido) {
    $('usernameInput').value = sugerido || '';
    pintarHint('');
    mostrarVista('viewUsername');
    $('usernameInput').focus();
    if (sugerido) consultarDisponibilidad(sugerido);
  }

  // ------------------------------------------------------------ arranque
  async function cargar() {
    if (VIAJE) { cargarViaje(); return; }
    if (modoPublico) { cargarPublico(); return; }
    $('supportLine').hidden = false;
    const prov = await pedir('/auth/providers');
    if (prov.ok) disponibles = prov.datos.disponibles || [];
    pintarBotonesDeEntrada();

    const { ok, datos } = await pedir('/auth/me');
    if (!ok) {
      $('loading').hidden = true;
      $('offline').hidden = false;
      return;
    }
    usuario = datos.usuario;
    if (!usuario) {
      // Vino a vincular la PC sin haber entrado: se le dice por que tiene
      // que entrar, y el codigo espera en la sesion.
      $('linkSignInNotice').hidden = !linkPendiente();
      mostrarVista('viewSignIn');
      return;
    }
    if (!usuario.username) {
      pedirNombre(PARAMS.get('sugerido') || sugeridoMail || '');
      return;
    }
    if (volverAVtc()) return;
    pintarCuenta();
    pintarVtc();
    // Cuantas solicitudes esperan respuesta, para el numerito del menu.
    pedir('/follow').then((r) => { if (r.ok) pintarBadge((r.datos.requests || []).length); });
  }

  // Vino de la pagina de una VTC (irAEntrar de vtc.js) o de un viaje a entrar:
  // de vuelta ahi. Solo a esas dos, solo un rato, y no si estaba vinculando la PC.
  function volverAVtc() {
    let guardado = null;
    try {
      guardado = JSON.parse(sessionStorage.getItem('truckdash_volver'));
      sessionStorage.removeItem('truckdash_volver');
    } catch (e) {}
    if (!guardado || linkPendiente() || typeof guardado.a !== 'string'
        || !['/vtc/', '/trip/'].some((p) => guardado.a.indexOf(p) === 0)) return false;
    if (Date.now() - guardado.cuando > 30 * 60 * 1000) return false;
    location.replace(guardado.a);
    return true;
  }

  // La VTC: el link del menu (si esta abierta para esta cuenta) y la empresa
  // debajo del nombre.
  async function pintarVtc() {
    const { ok, datos } = await pedir('/vtc/me');
    if (!ok || !datos.enabled) return;
    $('navVtc').hidden = false;
    pintarEmpresa(datos.vtc);
  }

  function pintarEmpresa(v) {
    const caja = $('userVtc');
    caja.hidden = !v;
    if (!v) return;
    caja.href = '/vtc/?' + encodeURIComponent(v.tag);
    caja.textContent = '[' + v.tag + '] ' + v.name;
    caja.style.setProperty('--e', v.color || 'var(--accent)');
  }

  function mostrarErrorDeVuelta() {
    const error = PARAMS.get('auth_error');
    if (error) {
      $('authError').textContent = t(error);
      $('authError').hidden = false;
    }
    if (PARAMS.get('vinculado')) avisar(t('savedOk'), 'ok');
    // Se limpian de la barra de direcciones SOLO los parametros de la vuelta
    // del proveedor: recargar no tiene que repetir el cartel. Borrar la
    // querystring entera se llevaba puesto cualquier otro parametro, que es
    // justo lo que pasa con ?api= al probar en local.
    // Sobre una copia: PARAMS lo sigue leyendo el resto del arranque (el
    // nombre sugerido, sin ir mas lejos), asi que borrarle claves aca dejaria
    // el formulario vacio otra vez.
    const limpios = new URLSearchParams(PARAMS.toString());
    let toco = false;
    ['auth_error', 'sugerido', 'vinculado', 'nuevo', 'link'].forEach((clave) => {
      if (limpios.has(clave)) { limpios.delete(clave); toco = true; }
    });
    if (toco) {
      const resto = limpios.toString();
      history.replaceState(null, '', location.pathname + (resto ? '?' + resto : ''));
    }
  }

  function armarSelectorDeIdioma() {
    const sel = $('langSelect');
    Object.keys(TRANSLATIONS).forEach((codigo) => {
      const op = document.createElement('option');
      op.value = codigo;
      op.textContent = NOMBRES_IDIOMA[codigo] || codigo;
      if (codigo === idioma) op.selected = true;
      sel.appendChild(op);
    });
    sel.addEventListener('change', () => {
      idioma = sel.value;
      try { localStorage.setItem(LANG_KEY, idioma); } catch (e) {}
      aplicarIdioma();
      pintarBotonesDeEntrada();
      if (usuario && usuario.username) pintarCuenta();
      else if (modoPublico) pintarPublico();
      else if (VIAJE) pintarViaje();
    });
  }

  // ------------------------------------------------------------ banderas
  // Chromium en Windows no dibuja las banderas de emoji, y ahi esta la mayor
  // parte de la gente que abre esto desde la PC donde juega. Se mide una vez
  // y, si no las dibuja, la hoja de estilos engancha una fuente que si.
  function dibujaBanderas() {
    try {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return true;   // sin canvas no se puede saber: no molestar
      ctx.font = '32px sans-serif';
      // Si las dibuja, el par es UN glifo y mide como un emoji solo. Si no,
      // son dos letras sueltas en sus recuadros y mide el doble.
      const par = ctx.measureText('\u{1F1E6}\u{1F1E8}').width;
      const una = ctx.measureText('\u{1F1E6}').width;
      return par < una * 1.8;
    } catch (e) { return true; }
  }

  function banderaDe(codigo) {
    // Los indicadores regionales son las dos letras corridas a U+1F1E6.
    if (!/^[A-Za-z]{2}$/.test(codigo)) return null;
    const cc = codigo.toUpperCase();
    return String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65,
                                0x1F1E6 + cc.charCodeAt(1) - 65);
  }

  let nombresDePais = null;
  function nombreDePais(codigo) {
    // Los sabe el navegador en los ocho idiomas. Una tabla propia serian
    // ocho listas de doscientos paises para mantener a mano.
    try {
      if (!nombresDePais || nombresDePais.idioma !== idioma) {
        nombresDePais = {
          idioma: idioma,
          nombres: new Intl.DisplayNames([idioma], { type: 'region' })
        };
      }
      return nombresDePais.nombres.of(codigo.toUpperCase()) || codigo;
    } catch (e) { return codigo; }
  }

  function listaDePaises(codigos, etiqueta) {
    const caja = document.createElement('div');
    caja.className = 'paises';
    if (etiqueta) {
      const etq = document.createElement('span');
      etq.className = 'etq';
      etq.textContent = etiqueta;
      caja.appendChild(etq);
    }
    codigos.forEach((codigo) => {
      const bandera = banderaDe(codigo);
      const nombre = nombreDePais(codigo);
      const span = document.createElement('span');
      // Un codigo que no sea de dos letras (un mod raro) sigue saliendo como
      // texto: mejor eso que un recuadro vacio.
      span.className = bandera ? 'bandera' : 'tag';
      span.textContent = bandera || codigo.toUpperCase();
      span.title = nombre;
      // Una bandera sola no le dice nada a un lector de pantalla.
      span.setAttribute('role', 'img');
      span.setAttribute('aria-label', nombre);
      caja.appendChild(span);
    });
    return caja;
  }

  // -------------------------------------------------------- estadisticas
  // El resumen lo calcula el servidor: la web ve los viajes de a diez, asi
  // que sumar aca daria el resumen de la primera pagina y lo llamaria "tus
  // estadisticas".
  let resumen = [];
  let resumenPedido = false;

  function nombreDeRegion(region, juego) {
    // En ETS2 es un pais: el nombre lo pone el navegador en el idioma
    // elegido. En ATS es un estado y viene con su nombre en ingles, que es
    // como se llaman (y como los muestra el juego). Un pais de un mod sin
    // codigo (Grand Utopia) va con el nombre que trae.
    if (!region) return null;
    if (juego === 'ets2' && region.code) return nombreDePais(region.code);
    return region.name || region.code || null;
  }

  function listaTop(titulo, items, texto) {
    if (!items || !items.length) return null;
    const caja = document.createElement('div');
    const h = document.createElement('h4');
    h.textContent = titulo;
    caja.appendChild(h);
    const ol = document.createElement('ol');
    items.forEach((it) => {
      const li = document.createElement('li');
      li.appendChild(document.createTextNode(texto(it)));
      const cuenta = document.createElement('span');
      cuenta.textContent = ' \u00b7 ' + t('logbookCount', it.trips);
      li.appendChild(cuenta);
      ol.appendChild(li);
    });
    caja.appendChild(ol);
    return caja;
  }

  function cifra(valor, etiqueta) {
    if (valor == null) return null;
    const caja = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = valor;
    const s = document.createElement('span');
    s.textContent = etiqueta;
    caja.appendChild(b);
    caja.appendChild(s);
    return caja;
  }

  function renglon(partes) {
    // Sin nada que decir no hay renglon: si no, un viaje sin velocidad
    // media ni paises dejaba una linea vacia ocupando lugar.
    const texto = partes.filter(Boolean).join(' \u00b7 ');
    if (!texto) return null;
    const div = document.createElement('div');
    div.className = 'renglon';
    div.textContent = texto;
    return div;
  }

  // La plata de un juego: una columna por moneda (euros y libras no se
  // suman) y una fila por concepto. Abajo, lo que quedo despues de peajes,
  // multas, ferries y penalidades; el combustible no, el juego no dice
  // cuanto se pago. Antes iba en renglones sueltos y no se leia.
  function tablaPlata(money) {
    const monedas = (money || []).filter((m) => m && m.currency);
    if (!monedas.length) return null;
    const gastos = (m) => (m.tolls || 0) + (m.fines || 0) + (m.ferries || 0) + (m.penalties || 0);
    const filas = [
      ['statsEarned', (m) => m.revenue, false],
      ['tripTolls', (m) => m.tolls, true],
      ['tripFines', (m) => m.fines, true],
      ['tripFerries', (m) => m.ferries, true],
      ['statsPenalties', (m) => m.penalties, true]
    ].filter(([, valor], i) => i === 0 || monedas.some((m) => valor(m)));
    const tabla = document.createElement('table');
    tabla.className = 'plata';
    if (monedas.length > 1) {
      const tr = document.createElement('tr');
      tr.appendChild(document.createElement('th'));
      monedas.forEach((m) => {
        const th = document.createElement('th');
        th.textContent = m.currency;
        tr.appendChild(th);
      });
      const cabeza = document.createElement('thead');
      cabeza.appendChild(tr);
      tabla.appendChild(cabeza);
    }
    const cuerpo = document.createElement('tbody');
    const fila = (rotulo, valores, clase) => {
      const tr = document.createElement('tr');
      if (clase) tr.className = clase;
      const th = document.createElement('th');
      th.textContent = rotulo;
      tr.appendChild(th);
      valores.forEach((v) => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      cuerpo.appendChild(tr);
    };
    filas.forEach(([clave, valor, resta]) => {
      fila(t(clave), monedas.map((m) => (valor(m) ? (resta ? '\u2212' : '') + plata(valor(m), m.currency) : '\u2014')),
           resta ? 'gasto' : null);
    });
    if (monedas.some(gastos)) {
      fila(t('statsNet'), monedas.map((m) => plata(m.revenue - gastos(m), m.currency)), 'neto');
    }
    tabla.appendChild(cuerpo);
    return tabla;
  }

  function sumar(caja, nodo) {
    if (nodo) caja.appendChild(nodo);
  }

  function bloqueJuego(s, conTitulo) {
    const caja = document.createElement('div');
    caja.className = 'juego';
    // Con dos juegos el nombre ya esta en la solapa.
    if (conTitulo) {
      const titulo = document.createElement('h3');
      titulo.textContent = (s.game || '').toUpperCase();
      caja.appendChild(titulo);
    }

    const cifras = document.createElement('div');
    cifras.className = 'cifras';
    [
      cifra(numero(s.trips), t('statsTrips')),
      cifra(numero(s.delivered), t('statsDelivered')),
      s.car_jobs ? cifra(numero(s.car_jobs), t('statsCarJobs')) : null,
      s.bus_jobs ? cifra(numero(s.bus_jobs), t('statsBusJobs')) : null,
      s.on_time ? cifra(numero(s.on_time), t('statsOnTime')) : null,
      s.late ? cifra(numero(s.late), t('statsLate')) : null,
      s.unfinished ? cifra(numero(s.unfinished), t('statsUnfinished')) : null,
      cifra(distancia(s.distance_km), t('statsDistance')),
      cifra(duracion(s.real_hours), t('statsWheel')),
      s.max_speed ? cifra(velocidad(s.max_speed), t('statsTopSpeed')) : null,
      s.damage_avg ? cifra(numero(s.damage_avg, 1) + ' %', t('statsDamage')) : null,
      s.fuel_used ? cifra(volumen(s.fuel_used), t('tripFuel')) : null
    ].filter(Boolean).forEach((c) => cifras.appendChild(c));
    caja.appendChild(cifras);

    // Manejo libre: lo de las sesiones que no fue viaje (ir a buscar la
    // carga, volver vacio). Lo calcula el servidor.
    if (s.free && (s.free.distance_km || s.free.real_hours)) {
      sumar(caja, renglon([t('statsFreeRoam', distancia(s.free.distance_km),
                             duracion(s.free.real_hours) || '0 min')]));
    }

    // La plata, por moneda: sumar euros con libras no da nada.
    sumar(caja, tablaPlata(s.money));
    // Por que la plata no cierra con la cantidad de viajes.
    if (s.modded) {
      const aviso = document.createElement('div');
      aviso.className = 'aviso';
      aviso.textContent = t('statsModded', numero(s.modded));
      caja.appendChild(aviso);
    }

    if ((s.countries || []).length) {
      caja.appendChild(listaDePaises(s.countries, t('statsCountries')));
    }
    // Lo mas repetido, de a tres. Lugares y empresas son de todo lo
    // manejado; vehiculo y carga van con cada vehiculo, mas abajo.
    const top = s.top || {};
    const generales = [
      listaTop(t(s.game === 'ats' ? 'topStates' : 'topCountries'), top.regions,
               (r) => nombreDeRegion(r, s.game) || '?'),
      listaTop(t('topCompanies'), top.companies, (c) => c.name),
      listaTop(t('topCities'), top.cities, (c) => c.name),
      listaTop(t('topRoutes'), top.city_pairs, (r) => r.from + ' \u2192 ' + r.to)
    ].filter(Boolean);

    // Con trabajos con auto (ATS) o con bus (Coaches, ETS2), cada vehiculo en
    // su solapa: otras cargas (o pasajeros) y otros numeros.
    const vehiculos = [['trucks', t('statsTabTrucks')]];
    if (s.cars && s.cars.trips) vehiculos.push(['cars', t('statsTabCars')]);
    if (s.buses && s.buses.trips) vehiculos.push(['buses', t('statsTabBuses')]);
    if (vehiculos.length > 1) {
      // Con solapas, lo general va arriba (de a dos) y lo de cada vehiculo
      // en su solapa.
      sumar(caja, grillaTops(generales, 'dos'));
      const pedida = leerPref(PREF_VEHICULO);
      const vista = vehiculos.some(([v]) => v === pedida) ? pedida : 'trucks';
      caja.appendChild(pestanas(vehiculos, vista, (v) => {
        guardarPref(PREF_VEHICULO, v);
        pintarResumen();
      }, 'chicas'));
      caja.appendChild(vista === 'cars' ? bloqueAutos(s.cars)
        : vista === 'buses' ? bloqueBuses(s.buses) : parteCamion(s));
    } else {
      caja.appendChild(parteCamion(s, generales));
    }
    return caja;
  }

  // Las listas cortas en una grilla de columnas fijas: con auto-fit quedaban
  // tres arriba, una sola en la fila de abajo y despues dos.
  function grillaTops(listas, columnas) {
    if (!listas.length) return null;
    const tops = document.createElement('div');
    tops.className = 'tops ' + columnas;
    listas.forEach((l) => tops.appendChild(l));
    return tops;
  }

  function parteCamion(s, generales) {
    const caja = document.createElement('div');
    const top = s.top || {};
    const listas = (generales || []).concat([
      listaTop(t('topTrucks'), top.trucks, (c) => c.name),
      listaTop(t('topCargo'), top.cargo, (c) => c.name)
    ].filter(Boolean));
    sumar(caja, grillaTops(listas, listas.length % 3 === 0 ? 'tres' : 'dos'));

    // Records personales: cada uno con el viaje que lo marco.
    const r = s.records || {};
    const bloques = document.createElement('div');
    bloques.className = 'tops dos';
    sumar(bloques, listaRecords([
      r.best_pay ? [t('recBestPay'), plata(r.best_pay.value, r.best_pay.currency), r.best_pay] : null,
      s.longest ? [t('statsLongest'), distancia(s.longest.distance_km), s.longest] : null,
      r.best_avg_speed ? [t('recBestAvg'), velocidad(r.best_avg_speed.value), r.best_avg_speed] : null,
      r.heaviest ? [t('recHeaviest'), [masa(r.heaviest.value), r.heaviest.cargo].filter(Boolean).join(' \u00b7 '), r.heaviest] : null,
      r.most_efficient ? [t('recEfficient'), consumo(r.most_efficient.value), r.most_efficient] : null
    ]));
    sumar(bloques, listaConsumo(t('fuelByTruckTitle'), s.fuel_by_truck));
    if (bloques.children.length) caja.appendChild(bloques);
    return caja;
  }

  // Botonera de solapas: la de los juegos y la de camion/auto.
  function pestanas(opciones, actual, alElegir, clase) {
    const caja = document.createElement('div');
    caja.className = 'pestanas' + (clase ? ' ' + clase : '');
    caja.setAttribute('role', 'tablist');
    opciones.forEach(([valor, texto]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pestana';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', valor === actual ? 'true' : 'false');
      b.textContent = texto;
      b.addEventListener('click', () => { if (valor !== actual) alElegir(valor); });
      caja.appendChild(b);
    });
    return caja;
  }

  // Preferencias de esta pantalla (que solapa mirabas). Sin almacenamiento
  // (ventana privada) anda igual: solo no se recuerda.
  const PREF_JUEGO = 'truckdash_stats_game';
  const PREF_VEHICULO = 'truckdash_stats_vehicle';
  function leerPref(clave) {
    try { return localStorage.getItem(clave); } catch (e) { return null; }
  }
  function guardarPref(clave, valor) {
    try { localStorage.setItem(clave, valor); } catch (e) { /* no se recuerda */ }
  }

  function listaRecords(filas) {
    const records = filas.filter(Boolean);
    if (!records.length) return null;
    const donde = (x) => [x.city_src, x.city_dst].filter(Boolean).join(' \u2192 ') || t('tripUnnamed');
    const caja = document.createElement('div');
    const h = document.createElement('h4');
    h.textContent = t('recordsTitle');
    caja.appendChild(h);
    const ul = document.createElement('ul');
    ul.className = 'records';
    records.forEach(([rotulo, valor, viaje]) => {
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = rotulo + ': ' + valor;
      li.appendChild(b);
      const sub = document.createElement('span');
      sub.textContent = ' \u00b7 ' + donde(viaje);
      li.appendChild(sub);
      ul.appendChild(li);
    });
    caja.appendChild(ul);
    return caja;
  }

  // Consumo por vehiculo, del que menos gasta al que mas: con los km que
  // midio el cliente, que son en los que se midio el combustible.
  function listaConsumo(titulo, items) {
    if (!items || !items.length) return null;
    const caja = document.createElement('div');
    const h = document.createElement('h4');
    h.textContent = titulo;
    caja.appendChild(h);
    const ul = document.createElement('ul');
    ul.className = 'records';
    items.forEach((c) => {
      const li = document.createElement('li');
      li.appendChild(document.createTextNode(c.name + ' \u00b7 '));
      const b = document.createElement('b');
      b.textContent = consumo(c.l_per_100km);
      li.appendChild(b);
      const sub = document.createElement('span');
      sub.textContent = ' \u00b7 ' + distancia(c.distance_km);
      li.appendChild(sub);
      ul.appendChild(li);
    });
    caja.appendChild(ul);
    return caja;
  }

  function bloqueAutos(c) {
    const caja = document.createElement('div');
    caja.className = 'autos';
    const cifras = document.createElement('div');
    cifras.className = 'cifras';
    [
      cifra(numero(c.trips), t('statsTrips')),
      cifra(numero(c.delivered), t('statsDelivered')),
      c.on_time ? cifra(numero(c.on_time), t('statsOnTime')) : null,
      cifra(distancia(c.distance_km), t('statsDistance')),
      cifra(duracion(c.real_hours), t('statsWheel')),
      c.fuel_used ? cifra(volumen(c.fuel_used), t('tripFuel')) : null,
      c.l_per_100km ? cifra(consumo(c.l_per_100km), t('statsAvgFuel')) : null
    ].filter(Boolean).forEach((x) => cifras.appendChild(x));
    caja.appendChild(cifras);

    sumar(caja, tablaPlata(c.money));

    const top = c.top || {};
    const tops = document.createElement('div');
    tops.className = 'tops';
    [
      listaTop(t('topCars'), top.vehicles, (x) => x.name),
      listaTop(t('topCargo'), top.cargo, (x) => x.name)
    ].filter(Boolean).forEach((l) => tops.appendChild(l));
    if (tops.children.length) caja.appendChild(tops);

    const r = c.records || {};
    const bloques = document.createElement('div');
    bloques.className = 'tops dos';
    sumar(bloques, listaRecords([
      r.best_pay ? [t('recBestPay'), plata(r.best_pay.value, r.best_pay.currency), r.best_pay] : null,
      r.longest ? [t('statsLongest'), distancia(r.longest.value), r.longest] : null,
      r.best_avg_speed ? [t('recBestAvg'), velocidad(r.best_avg_speed.value), r.best_avg_speed] : null
    ]));
    sumar(bloques, listaConsumo(t('fuelByCarTitle'), c.fuel_by_vehicle));
    if (bloques.children.length) caja.appendChild(bloques);
    return caja;
  }

  // Los trabajos de bus (DLC Coaches, ETS2), como los autos: sin carga, con
  // pasajeros, paradas y lineas. Lo arma la API ("buses" de /trips/stats).
  function bloqueBuses(b) {
    const caja = document.createElement('div');
    caja.className = 'autos';
    const cifras = document.createElement('div');
    cifras.className = 'cifras';
    [
      cifra(numero(b.trips), t('statsTrips')),
      cifra(numero(b.delivered), t('statsDelivered')),
      b.on_time ? cifra(numero(b.on_time), t('statsOnTime')) : null,
      b.passengers ? cifra(numero(b.passengers), t('statsPassengers')) : null,
      b.stops ? cifra(numero(b.stops), t('statsStopsMade')) : null,
      cifra(distancia(b.distance_km), t('statsDistance')),
      cifra(duracion(b.real_hours), t('statsWheel')),
      b.fuel_used ? cifra(volumen(b.fuel_used), t('tripFuel')) : null,
      b.l_per_100km ? cifra(consumo(b.l_per_100km), t('statsAvgFuel')) : null
    ].filter(Boolean).forEach((x) => cifras.appendChild(x));
    caja.appendChild(cifras);

    sumar(caja, tablaPlata(b.money));

    const top = b.top || {};
    const tops = document.createElement('div');
    tops.className = 'tops';
    [
      listaTop(t('topBuses'), top.vehicles, (x) => x.name),
      listaTop(t('topLines'), top.lines, (x) => x.name),
      listaTop(t('topStops'), top.stops, (x) => x.name)
    ].filter(Boolean).forEach((l) => tops.appendChild(l));
    if (tops.children.length) caja.appendChild(tops);

    const r = b.records || {};
    const bloques = document.createElement('div');
    bloques.className = 'tops dos';
    sumar(bloques, listaRecords([
      r.best_pay ? [t('recBestPay'), plata(r.best_pay.value, r.best_pay.currency), r.best_pay] : null,
      r.most_passengers ? [t('recMostPassengers'), numero(r.most_passengers.value), r.most_passengers] : null,
      r.longest ? [t('statsLongest'), distancia(r.longest.value), r.longest] : null,
      r.best_avg_speed ? [t('recBestAvg'), velocidad(r.best_avg_speed.value), r.best_avg_speed] : null
    ]));
    sumar(bloques, listaConsumo(t('fuelByBusTitle'), b.fuel_by_vehicle));
    if (bloques.children.length) caja.appendChild(bloques);
    return caja;
  }

  function pintarResumen() {
    const cuerpo = $('statsBody');
    cuerpo.innerHTML = '';
    // Un juego por vez: los dos juntos eran la mitad de la pagina.
    if (resumen.length > 1) {
      const juegos = resumen.map((s) => s.game);
      const pedido = leerPref(PREF_JUEGO);
      const actual = juegos.includes(pedido) ? pedido : juegos[0];
      cuerpo.appendChild(pestanas(resumen.map((s) => [s.game, (s.game || '').toUpperCase()]), actual, (g) => {
        guardarPref(PREF_JUEGO, g);
        pintarResumen();
      }));
      cuerpo.appendChild(bloqueJuego(resumen.find((s) => s.game === actual), false));
    } else {
      resumen.forEach((s) => cuerpo.appendChild(bloqueJuego(s, true)));
    }
    if (resumen.length) {
      const nota = document.createElement('div');
      nota.className = 'nota-stats';
      nota.textContent = t('statsOnlyTrips');
      cuerpo.appendChild(nota);
    }
    $('cardStats').hidden = resumen.length === 0;
  }

  async function traerResumen() {
    const { ok, datos } = await pedir('/trips/stats');
    if (!ok) return;
    resumen = datos.stats || [];
    pintarResumen();
    // Las entregas de la cinta salen de aca: las tres peticiones vuelven en
    // cualquier orden y cada una repinta lo que le toca.
    pintarCinta();
  }

  // ------------------------------------------------------------- viajes
  // Los totales salen de /sessions/totals y NO de sumar los viajes: los
  // kilometros de un viaje tambien son kilometros de sesion, asi que sumar
  // las dos tablas los cuenta dos veces. El backend tiene esa ruta
  // justamente para que esa cuenta se haga en un solo lugar.
  // Las unidades son las de la app: mismo dominio, misma clave, misma
  // preferencia. Se pueden cambiar desde aca o desde la app, pero es UNA
  // sola: cambiarla aca la cambia alla, y no hay dos interruptores que
  // digan cosas distintas.
  const AJUSTES_APP = 'truckdash_settings';
  let enMillas = (() => {
    try {
      const cfg = JSON.parse(localStorage.getItem(AJUSTES_APP)) || {};
      return !!cfg.useImperial;
    } catch (e) { return false; }
  })();
  function imperial() { return enMillas; }

  function armarSelectorDeUnidades() {
    const sel = $('unitSelect');
    sel.value = enMillas ? 'mi' : 'km';
    sel.addEventListener('change', () => {
      enMillas = sel.value === 'mi';
      try {
        // Se escribe encima de lo que ya tiene la app: ese objeto guarda
        // todos sus ajustes, no solo este.
        const cfg = JSON.parse(localStorage.getItem(AJUSTES_APP)) || {};
        cfg.useImperial = enMillas;
        localStorage.setItem(AJUSTES_APP, JSON.stringify(cfg));
      } catch (e) {}
      if (usuario && usuario.username) pintarCuenta();
      else if (modoPublico) pintarPublico();
      else if (VIAJE) pintarViaje();
    });
  }

  function numero(valor, decimales) {
    return valor.toLocaleString(idioma, { maximumFractionDigits: decimales || 0 });
  }
  function distancia(km) {
    if (km == null) return null;
    return imperial() ? numero(km * 0.621371) + ' mi' : numero(km) + ' km';
  }
  function velocidad(kmh) {
    if (kmh == null) return null;
    return imperial() ? numero(kmh * 0.621371) + ' mph' : numero(kmh) + ' km/h';
  }
  function volumen(litros) {
    if (litros == null) return null;
    return imperial() ? numero(litros * 0.264172) + ' gal' : numero(litros) + ' L';
  }
  function masa(kg) {
    if (kg == null) return null;
    return imperial() ? numero(kg * 2.20462) + ' lb' : numero(kg / 1000, 1) + ' t';
  }
  function duracion(horas) {
    if (horas == null) return null;
    const min = Math.round(horas * 60);
    if (min < 60) return min + ' min';
    // "9 h" y no "9 h 00": las horas justas son comunes (dormir son 9).
    if (min % 60 === 0) return (min / 60) + ' h';
    return Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0');
  }
  function consumo(litrosCada100) {
    // En millas, mpg (galon de EE. UU.): 235,215 / (l/100 km).
    if (litrosCada100 == null) return null;
    return imperial() ? numero(235.215 / litrosCada100, 1) + ' mpg'
                      : numero(litrosCada100, 1) + ' L/100 km';
  }
  function plata(monto, moneda) {
    // Sin convertir: el dinero del juego es del juego, y dos economias no se
    // comparan aunque las dos digan "EUR".
    if (monto == null) return null;
    return numero(monto) + (moneda ? ' ' + moneda : '');
  }

  function linea(partes) {
    const div = document.createElement('div');
    div.className = 'sub';
    div.textContent = partes.filter(Boolean).join(' \u00b7 ');
    return div;
  }

  function etiqueta(clase, texto) {
    const span = document.createElement('span');
    span.className = 'tag ' + clase;
    span.textContent = texto;
    return span;
  }

  // ------------------------------------------------------- detalle del viaje
  // Mapa de calor de velocidad: cada tramo de verde (lento) a rojo (rapido).
  // La escala es la del propio viaje, hasta el percentil 95: con un tope fijo
  // un viaje de pueblo saldria todo verde, y con el maximo un pico de un
  // segundo dejaria todo lo demas en verde.
  function topeDeVelocidad(segmentos) {
    const velocidades = [];
    segmentos.forEach((seg) => seg.forEach((p) => { if (p.length > 2) velocidades.push(p[2]); }));
    if (velocidades.length < 2) return null;
    velocidades.sort((a, b) => a - b);
    return Math.max(30, velocidades[Math.floor(0.95 * (velocidades.length - 1))]);
  }
  function colorDeVelocidad(kmh, tope) {
    const f = Math.max(0, Math.min(1, kmh / tope));
    return 'hsl(' + Math.round(120 - 120 * f) + ', 80%, 50%)';
  }

  function leyendaDeVelocidad(tope) {
    const caja = document.createElement('div');
    caja.className = 'leyenda-vel';
    caja.appendChild(document.createTextNode(t('tripSpeed') + ' '));
    const min = document.createElement('span');
    min.textContent = velocidad(0);
    caja.appendChild(min);
    const barra = document.createElement('i');
    caja.appendChild(barra);
    const max = document.createElement('span');
    max.textContent = velocidad(tope);
    caja.appendChild(max);
    return caja;
  }

  // Un salto de mas de 1,5 km entre dos puntos seguidos no es manejo: es un
  // teletransporte (quick job, ferry, tren, viaje rapido). El cliente ya no
  // los une, pero los viajes guardados antes si: aca se cortan al dibujar, y
  // un punto suelto antes del salto (de donde salio el quick job) se saca.
  const SALTO_MAXIMO_M = 1500;
  function cortarSaltos(segmentos) {
    const salida = [];
    segmentos.forEach((seg) => {
      let actual = [];
      seg.forEach((p) => {
        const previo = actual[actual.length - 1];
        if (previo && Math.hypot(p[0] - previo[0], p[1] - previo[1]) > SALTO_MAXIMO_M) {
          if (actual.length > 1) salida.push(actual);
          actual = [];
        }
        actual.push(p);
      });
      if (actual.length) salida.push(actual);
    });
    // Un punto solo al principio, lejos de todo lo demas, es de antes de
    // empezar: dibujarlo dejaba una punta azul a 22 km del viaje.
    if (salida.length > 1 && salida[0].length === 1) {
      const a = salida[0][0], b = salida[1][0];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > SALTO_MAXIMO_M) salida.shift();
    }
    return salida;
  }

  function dibujarRecorrido(segmentosCrudos) {
    // El recorrido es un array de SEGMENTOS, no una linea sola: manejar con
    // el cliente cerrado deja un agujero, y ese agujero va punteado. Unir
    // los extremos con una recta seria dibujar un tramo que nunca manejo.
    const segmentos = cortarSaltos(segmentosCrudos);
    const puntos = [];
    segmentos.forEach((seg) => seg.forEach((p) => puntos.push(p)));
    if (puntos.length < 2) return null;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    puntos.forEach((p) => {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    });
    const ancho = (maxX - minX) || 1, alto = (maxY - minY) || 1;
    const aire = Math.max(ancho, alto) * 0.06;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'ruta');
    // La z del juego crece hacia el sur y la y del SVG hacia abajo, asi que
    // el norte queda arriba sin dar vuelta nada.
    svg.setAttribute('viewBox',
      [minX - aire, minY - aire, ancho + aire * 2, alto + aire * 2].join(' '));
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    // La forma del recorrido decide el ancho; el alto lo pone el CSS.
    svg.style.aspectRatio = (ancho + aire * 2) + ' / ' + (alto + aire * 2);

    const linea = (clase, puntos2) => {
      const el = document.createElementNS(SVG_NS, 'polyline');
      el.setAttribute('class', clase);
      el.setAttribute('points', puntos2.map((p) => p[0] + ',' + p[1]).join(' '));
      // Sin esto el grosor se escala con el viewBox y un viaje corto sale
      // con una linea finita y uno largo con una gruesa.
      el.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(el);
    };
    // Con velocidad, tramo por tramo y del color de su velocidad; sin ella
    // (los viajes de antes de que el cliente la mandara), en azul como
    // siempre.
    const tope = topeDeVelocidad(segmentos);
    const tramos = document.createElementNS(SVG_NS, 'g');
    segmentos.forEach((seg, i) => {
      if (seg.length > 1) {
        if (tope && seg.every((p) => p.length > 2)) {
          for (let k = 1; k < seg.length; k++) {
            const a = seg[k - 1], b = seg[k];
            const el = document.createElementNS(SVG_NS, 'line');
            el.setAttribute('class', 'tramo');
            el.setAttribute('x1', a[0]); el.setAttribute('y1', a[1]);
            el.setAttribute('x2', b[0]); el.setAttribute('y2', b[1]);
            el.setAttribute('stroke', colorDeVelocidad((a[2] + b[2]) / 2, tope));
            el.setAttribute('vector-effect', 'non-scaling-stroke');
            tramos.appendChild(el);
          }
        } else {
          linea('traza', seg);
        }
      }
      const previo = segmentos[i - 1];
      if (previo && previo.length && seg.length) {
        linea('hueco', [previo[previo.length - 1], seg[0]]);
      }
    });
    svg.appendChild(tramos);
    [[puntos[0], ''], [puntos[puntos.length - 1], ' fin']].forEach(([p, extra]) => {
      const c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('class', 'punta' + extra);
      c.setAttribute('cx', p[0]);
      c.setAttribute('cy', p[1]);
      c.setAttribute('r', Math.max(ancho, alto) / 90);
      svg.appendChild(c);
    });
    return svg;
  }

  // El recorrido solo no dice donde fue: las ciudades van escritas en las
  // puntas. En HTML encima del SVG y no como texto del SVG, que se escala
  // con el viewBox y saldria de un tamano distinto en cada viaje. La caja
  // tiene la misma proporcion que el dibujo, asi los porcentajes calzan.
  function conNombres(svg, nombres) {
    const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number);
    if (vb.length !== 4 || !vb[2] || !vb[3]) return svg;
    const caja = document.createElement('div');
    caja.className = 'mapa-ruta';
    caja.style.setProperty('--r', String(vb[2] / vb[3]));
    caja.appendChild(svg);
    const puntas = svg.querySelectorAll('circle.punta');
    const lugares = [];
    nombres.forEach((nombre, i) => {
      const punta = puntas[i];
      // Ida y vuelta a la misma ciudad: un solo nombre.
      if (!nombre || !punta || (i === 1 && nombre === nombres[0])) return;
      const x = (Number(punta.getAttribute('cx')) - vb[0]) / vb[2] * 100;
      const y = (Number(punta.getAttribute('cy')) - vb[1]) / vb[3] * 100;
      const e = document.createElement('span');
      e.className = 'nombre-punta' + (i ? ' fin' : '');
      e.textContent = nombre;
      e.style.left = x.toFixed(2) + '%';
      e.style.top = y.toFixed(2) + '%';
      if (x > 55) e.classList.add('izq');
      // Las dos puntas muy juntas: la segunda va debajo para no taparse.
      if (lugares.some(([x2, y2]) => Math.abs(x2 - x) < 30 && Math.abs(y2 - y) < 12)) e.classList.add('abajo');
      lugares.push([x, y]);
      caja.appendChild(e);
    });
    return caja;
  }

  function panelDetalle(v) {
    const caja = document.createElement('div');
    caja.className = 'detalle';
    const d = v._detalle;
    if (!d) { sumar(caja, renglon([t('loading')])); return caja; }

    const dibujo = dibujarRecorrido(d.route || []);
    if (dibujo) {
      // El destino solo en la punta de un viaje entregado: en uno en curso,
      // cancelado o sin terminar la punta es donde quedo el camion, y con
      // "Keflavik" ahi 2 km dentro de Holmavik parecian el viaje entero
      // (Discord 12-11, linuxmeow).
      caja.appendChild(conNombres(dibujo, [d.city_src, d.status === 'delivered' ? d.city_dst : null]));
      const tope = topeDeVelocidad(cortarSaltos(d.route || []));
      if (tope) caja.appendChild(leyendaDeVelocidad(tope));
      // Solo se aclara si hay hueco: en un viaje entero no hay nada que
      // explicar.
      if (cortarSaltos(d.route || []).length > 1) sumar(caja, renglon([t('tripRouteGaps')]));
    } else {
      sumar(caja, renglon([t('tripNoRoute')]));
    }
    // Paso un tope del servidor (tramos o puntos): se dice que falta, para
    // que un hueco en el mapa o unos km de menos no parezcan un error.
    if (d.trimmed) sumar(caja, renglon([t('tripTrimmed')]));
    // Un viaje para la VTC: si cuenta, y si la empresa lo saco, por que.
    if (d.vtc && d.status === 'delivered') {
      sumar(caja, renglon([t(d.vtc_counts ? 'tripVtc' : 'tripVtcNo'),
        d.vtc_review_reason ? t('tripVtcReason', d.vtc_review_reason) : null]));
    }
    // Abandonado no es un error nuestro ni del jugador: dejamos de verlo. Lo
    // mas comun es haberlo entregado con el cliente cerrado, y sin esto
    // llegaba como "entregue y dice abandonado".
    if (d.status === 'abandoned') sumar(caja, renglon([t('tripAbandonedHelp')]));

    const empresas = [d.company_src, d.company_dst].filter(Boolean).join(' \u2192 ');
    if (empresas) sumar(caja, renglon([empresas]));
    sumar(caja, renglon([
      d.truck_name || d.truck_brand ? t(etiquetaDeVehiculo(d)) + ' ' + [d.truck_brand, d.truck_name].filter(Boolean).join(' ') : null,
      d.distance_planned_km ? t('tripPlanned') + ' ' + distancia(d.distance_planned_km) : null,
      // La de la columna de la tabla. Sin ella, el detalle daba planeado y
      // rastreado (315 y 320) y la tabla un tercero (322) sin decir de donde
      // salia (Discord 12-11).
      d.distance_game_km ? t('tripGameDistance') + ' ' + distancia(d.distance_game_km) : null,
      d.distance_tracked_km ? t('tripTracked', distancia(d.distance_tracked_km)) : null
    ]));
    // Los tiempos en horas de juego, como los muestra el juego. El total
    // (de tomar el trabajo a entregarlo) trae paradas y sueno, asi que se
    // dice cuanto fue durmiendo: si no, 4 h 11 contra 13 h 30 parece un
    // error. "4 h 11 al volante · 13 h 30 en total, 9 h durmiendo".
    // Aproximado cuando el juego no dio la hora de inicio (trabajo especial,
    // o seguido despues de reabrir el juego): sale de cuando se lo vio.
    const total = d.total_game_hours
      ? t('tripTotalTime', (d.total_game_hours_approx ? '≈ ' : '') + duracion(d.total_game_hours)) : null;
    const sueno = d.sleep_hours ? t('tripAsleep', duracion(d.sleep_hours)) : null;
    sumar(caja, renglon([
      d.game_hours ? t('tripWheel', duracion(d.game_hours)) : null,
      total && sueno ? total + ', ' + sueno : (total || sueno)
    ]));
    sumar(caja, renglon([
      d.avg_speed ? t('tripAvgSpeed') + ' ' + velocidad(d.avg_speed) : null,
      d.max_speed ? t('statsTopSpeed') + ' ' + velocidad(d.max_speed) : null
    ]));
    sumar(caja, listaDeParadas(d.bus_stops));
    if ((d.countries || []).length) caja.appendChild(listaDePaises(d.countries));
    return caja;
  }

  // "Camion", "Vehiculo" (un auto de ATS) o "Bus" delante del modelo.
  function etiquetaDeVehiculo(v) {
    return v.job_kind === 'bus' ? 'tripBus' : v.job_kind === 'car' ? 'tripVehicle' : 'tripTruck';
  }

  // Hora del juego (minutos absolutos, el 0 es un lunes a las 00:00) como
  // "mié 08:37": el dia ayuda en una linea que pasa la medianoche. El nombre
  // del dia sale de Intl, como en la app (el 1-1-2024 fue lunes).
  function horaDelJuego(minutos) {
    if (!Number.isFinite(minutos) || minutos <= 0) return null;
    const m = Math.floor(minutos);
    let dia = '';
    try {
      dia = new Date(Date.UTC(2024, 0, 1 + Math.floor(m / 1440) % 7))
        .toLocaleDateString(idioma, { weekday: 'short', timeZone: 'UTC' });
    } catch (e) { /* sin Intl, solo la hora */ }
    const h = Math.floor((m % 1440) / 60), mm = m % 60;
    return (dia ? dia + ' ' : '') + String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }

  // Las etapas de un trabajo de bus: cada parada con la salida (la primera) o
  // la llegada, real si el juego la mando y si no la planificada, lo tarde que
  // llego y los pasajeros que subieron y bajaron. Lo guarda la API (bus_stops)
  // desde que el cliente las manda.
  function listaDeParadas(paradas) {
    if (!Array.isArray(paradas) || paradas.length < 2) return null;
    const caja = document.createElement('div');
    caja.className = 'paradas';
    const titulo = document.createElement('h4');
    titulo.textContent = t('tripStops', numero(paradas.length));
    caja.appendChild(titulo);
    const lista = document.createElement('ol');
    paradas.forEach((p, k) => {
      const fila = document.createElement('li');
      const nombre = document.createElement('span');
      nombre.className = 'parada-nombre';
      nombre.textContent = p.name || p.id || '?';
      fila.appendChild(nombre);
      const planificada = k === 0 ? p.departurePlanned : p.arrivalPlanned;
      const real = k === 0 ? p.departureActual : p.arrivalActual;
      const hora = horaDelJuego(real || planificada);
      const datos = [];
      // "salio 08:37" / "llego 08:37" con la hora real; sin ella, la del plan
      // ("sale" / "prevista"): un viaje sin terminar no llego a las ultimas.
      if (hora) {
        datos.push(t(k === 0 ? (real ? 'stopDeparted' : 'stopDeparts') : (real ? 'stopArrived' : 'stopDue'), hora));
      }
      if (real && planificada && real > planificada) datos.push(t('stopLate', duracion((real - planificada) / 60)));
      const suben = p.boardingActual || p.boardingPlanned;
      const bajan = p.alightingActual || p.alightingPlanned;
      if (suben) datos.push(t('stopBoarding', numero(suben)));
      if (bajan) datos.push(t('stopAlighting', numero(bajan)));
      const detalle = document.createElement('span');
      detalle.className = 'parada-datos' + (real && planificada && real > planificada ? ' tarde' : '');
      detalle.textContent = datos.join(' · ');
      fila.appendChild(detalle);
      lista.appendChild(fila);
    });
    caja.appendChild(lista);
    return caja;
  }

  // --------------------------------------------------------- manejando ahora
  async function traerActivo() {
    const { ok, datos } = await pedir('/trips/active');
    const caja = $('drivingBody');
    caja.innerHTML = '';
    const v = ok ? datos.trip : null;
    $('cardDriving').hidden = !v;
    if (!v) return;
    const ruta = document.createElement('a');
    ruta.className = 'ruta-ahora a-viaje';
    ruta.href = linkDeViaje(v.id);
    ruta.textContent = [v.city_src, v.city_dst].filter(Boolean).join(' \u2192 ') || t('tripUnnamed');
    caja.appendChild(ruta);
    sumar(caja, renglon([v.cargo, masa(v.cargo_mass), [v.truck_brand, v.truck_name].filter(Boolean).join(' ')]));
    // El avance con lo que midio el cliente contra lo planeado: es lo unico
    // que hay mientras se maneja (la distancia del juego llega al entregar).
    const hecho = v.distance_tracked_km || 0, total = v.distance_planned_km || 0;
    if (total) {
      const barra = document.createElement('div');
      barra.className = 'barrita';
      const lleno = document.createElement('i');
      lleno.style.width = Math.min(100, hecho / total * 100).toFixed(1) + '%';
      barra.appendChild(lleno);
      caja.appendChild(barra);
      sumar(caja, renglon([t('drivingProgress', distancia(hecho), distancia(total)),
                           t('drivingStarted', hace(v.started_at))]));
    } else {
      sumar(caja, renglon([t('drivingStarted', hace(v.started_at))]));
    }
  }

  // ------------------------------------------------------------------ logros
  // La API dice cuales estan y cuando; el nombre, la descripcion y el icono
  // los pone la web por el id, en los ocho idiomas.
  let logros = [];
  const ICONOS_LOGRO = {
    entrega: 'M3 7h11v9H3zm11 3h4l3 3v3h-7zM6.5 19a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
    ruta: 'M12 2a6 6 0 0 1 6 6c0 4.5-6 11-6 11S6 12.5 6 8a6 6 0 0 1 6-6zm0 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4 21h16v1.5H4z',
    mundo: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 2.1A8 8 0 0 0 4.1 11H8c.1-2.6.9-5 3-6.9zm2 0c2.1 1.9 2.9 4.3 3 6.9h3.9A8 8 0 0 0 13 4.1zM10 11h4c-.1-2.3-.8-4.3-2-5.8-1.2 1.5-1.9 3.5-2 5.8zm-5.9 2A8 8 0 0 0 11 19.9c-2.1-1.9-2.9-4.3-3-6.9zm5.9 0c.1 2.3.8 4.3 2 5.8 1.2-1.5 1.9-3.5 2-5.8zm6 0c-.1 2.6-.9 5-3 6.9a8 8 0 0 0 6.9-6.9z',
    reloj: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1 4v7l5 3 1-1.6-4-2.4V6z',
    escudo: 'M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5zm-1.2 13.4L17 9.2l-1.4-1.4-4.8 4.8-2.4-2.4L7 11.6z',
    pesa: 'M6 5h3v14H6zm9 0h3v14h-3zM2 8h3v8H2zm17 0h3v8h-3zM9 11h6v2H9z',
    barco: 'M4 14h16l-2 6H6zm2-8h5V3h2v3h5v6H6zm2 2v2h8V8z',
    moneda: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm1 4h-2v1.1c-1.8.4-3 1.6-3 3.1 0 1.9 1.6 2.7 3.6 3.2 1.6.4 2.1.8 2.1 1.4 0 .7-.8 1.2-1.9 1.2-1.3 0-2-.6-2.1-1.4H7.9c.1 1.7 1.3 2.8 3.1 3.2V19h2v-1.2c1.9-.4 3.1-1.6 3.1-3.2 0-2.2-1.9-2.9-3.8-3.4-1.4-.3-1.9-.7-1.9-1.3s.6-1.1 1.7-1.1c1.1 0 1.7.5 1.8 1.2h1.9c-.1-1.5-1.1-2.6-2.8-3z',
    dos: 'M2 6h9v12H2zm11 0h9v12h-9zM4 8v8h5V8zm11 0v8h5V8z',
    auto: 'M5 11l1.6-4.5A2 2 0 0 1 8.5 5h7a2 2 0 0 1 1.9 1.5L19 11a2 2 0 0 1 2 2v4h-2v1.5a1.5 1.5 0 0 1-3 0V17H8v1.5a1.5 1.5 0 0 1-3 0V17H3v-4a2 2 0 0 1 2-2zm2.1 0h9.8l-1.1-3.4a1 1 0 0 0-.9-.6h-5.8a1 1 0 0 0-.9.6zM6.5 15a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zm11 0a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4z'
  };

  function datosDeLogro(l) {
    // [icono, titulo, descripcion, como mostrar el progreso]
    const m = /^(deliveries|km|long_haul|countries|states)_(\d+)$/.exec(l.id);
    if (m) {
      const n = Number(m[2]);
      if (m[1] === 'deliveries') {
        return n === 1 ? ['entrega', t('achFirst_t'), t('achFirst_d'), numero]
                       : ['entrega', t('achDeliveries_t', numero(n)), t('achDeliveries_d', numero(n)), numero];
      }
      if (m[1] === 'km') return ['ruta', t('achKm_t', distancia(n)), t('achKm_d', distancia(n)), distancia];
      if (m[1] === 'long_haul') {
        return ['ruta', t(n >= 2500 ? 'achUltraLong_t' : 'achLong_t'), t('achLong_d', distancia(n)), distancia];
      }
      if (m[1] === 'countries') return ['mundo', t('achCountries_t', n), t('achCountries_d', n), numero];
      return ['mundo', t('achStates_t', n), t('achStates_d', n), numero];
    }
    const meta = l.progress ? l.progress.goal : 0;
    switch (l.id) {
      case 'on_time_streak': return ['reloj', t('achStreak_t'), t('achStreak_d', meta), numero];
      case 'clean_record': return ['escudo', t('achClean_t'), t('achClean_d', meta), numero];
      case 'spotless': return ['escudo', t('achSpotless_t'), t('achSpotless_d', distancia(300)), null];
      case 'heavy_load': return ['pesa', t('achHeavy_t'), t('achHeavy_d', masa(30000)), null];
      case 'ferry': return ['barco', t('achFerry_t'), t('achFerry_d'), null];
      case 'big_payday': return ['moneda', t('achPayday_t'), t('achPayday_d', numero(100000)), null];
      case 'both_games': return ['dos', t('achBoth_t'), t('achBoth_d'), null];
      case 'car_job': return ['auto', t('achCar_t'), t('achCar_d'), null];
      default: return ['entrega', l.id, '', null];
    }
  }

  function tarjetaLogro(l) {
    const [icono, titulo, desc, formato] = datosDeLogro(l);
    const caja = document.createElement('div');
    caja.className = 'logro' + (l.unlocked_at ? '' : ' bloqueado');
    const circulo = document.createElement('div');
    circulo.className = 'icono';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const camino = document.createElementNS(SVG_NS, 'path');
    camino.setAttribute('d', ICONOS_LOGRO[icono] || ICONOS_LOGRO.entrega);
    svg.appendChild(camino);
    circulo.appendChild(svg);
    caja.appendChild(circulo);
    const texto = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = titulo;
    texto.appendChild(b);
    const d = document.createElement('span');
    d.className = 'desc';
    d.textContent = desc;
    texto.appendChild(d);
    const pie = document.createElement('span');
    pie.className = 'pie';
    if (l.unlocked_at) {
      pie.textContent = t('achUnlocked', fechaCorta(l.unlocked_at));
    } else if (formato && l.progress && l.progress.goal > 1) {
      pie.textContent = formato(l.progress.value) + ' / ' + formato(l.progress.goal);
      const barra = document.createElement('div');
      barra.className = 'barrita';
      const lleno = document.createElement('i');
      lleno.style.width = Math.min(100, l.progress.value / l.progress.goal * 100).toFixed(1) + '%';
      barra.appendChild(lleno);
      texto.appendChild(pie);
      texto.appendChild(barra);
      caja.appendChild(texto);
      return caja;
    } else {
      pie.textContent = t('achLocked');
    }
    texto.appendChild(pie);
    caja.appendChild(texto);
    return caja;
  }

  function ordenarLogros(lista) {
    // Primero los desbloqueados, del mas nuevo; despues los que faltan, del
    // que esta mas cerca.
    const avance = (l) => (l.progress && l.progress.goal ? l.progress.value / l.progress.goal : 0);
    return lista.slice().sort((a, b) => {
      if (a.unlocked_at && b.unlocked_at) return b.unlocked_at.localeCompare(a.unlocked_at);
      if (a.unlocked_at) return -1;
      if (b.unlocked_at) return 1;
      return avance(b) - avance(a);
    });
  }

  function pintarLogros() {
    const hechos = logros.filter((l) => l.unlocked_at).length;
    const grilla = $('achievementsGrid');
    grilla.innerHTML = '';
    ordenarLogros(logros).forEach((l) => grilla.appendChild(tarjetaLogro(l)));
    $('achievementsCount').textContent = t('achCount', hechos, logros.length);
    // En el resumen, los ultimos cuatro (en el perfil publico, todos).
    const recientesLogros = ordenarLogros(logros.filter((l) => l.unlocked_at));
    const muestra = modoPublico ? recientesLogros : recientesLogros.slice(0, 4);
    const chica = $('recentAchGrid');
    chica.innerHTML = '';
    muestra.forEach((l) => chica.appendChild(tarjetaLogro(l)));
    $('recentAchCount').textContent = modoPublico ? numero(hechos) : t('achCount', hechos, logros.length);
    $('cardRecentAch').hidden = muestra.length === 0;
  }

  async function traerLogros() {
    const { ok, datos } = await pedir('/trips/achievements');
    if (!ok) return;
    logros = datos.achievements || [];
    pintarLogros();
  }

  // ------------------------------------------------------------- exportar CSV
  async function exportarCsv() {
    // Todo el logbook con los filtros que esten puestos, de a 50 (el tope
    // de la API). Se arma en el navegador: el archivo no pasa por otro lado.
    const boton = $('btnExportCsv');
    boton.disabled = true;
    const todos = [];
    let total = Infinity;
    while (todos.length < total) {
      const consulta = ['limite=50', 'desde=' + todos.length].concat(filtrosDelLogbook());
      const { ok, datos } = await pedir('/trips?' + consulta.join('&'));
      if (!ok) { boton.disabled = false; avisar(t('error'), 'bad'); return; }
      const pagina = datos.trips || [];
      total = datos.total != null ? datos.total : todos.length + pagina.length;
      todos.push(...pagina);
      if (!pagina.length) break;
    }
    const columnas = ['started_at', 'delivered_at', 'game', 'job_kind', 'status', 'city_src', 'city_dst',
      'company_src', 'company_dst', 'cargo', 'cargo_mass', 'distance_planned_km',
      'distance_game_km', 'distance_tracked_km', 'game_hours', 'total_game_hours', 'total_game_hours_approx',
      'sleep_hours', 'real_hours', 'revenue', 'currency', 'modded', 'fuel_used', 'tolls',
      'fines', 'ferries', 'cancel_penalty', 'damage_delta', 'on_time', 'truck_brand', 'truck_name',
      'countries', 'note', 'trimmed', 'bus_stops'];
    const celdaCsv = (valor) => {
      if (valor == null) return '';
      const texto = Array.isArray(valor) ? valor.join(' ') : String(valor);
      return /[",\n\r;]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
    };
    // Las paradas de un bus, por nombre y en orden ("Brussels > Duisburg > ...").
    const valorCsv = (v, c) => (c === 'bus_stops' && Array.isArray(v[c])
      ? v[c].map((p) => p.name || p.id || '?').join(' > ') : v[c]);
    const lineas = [columnas.join(',')].concat(
      todos.map((v) => columnas.map((c) => celdaCsv(valorCsv(v, c))).join(',')));
    // La marca BOM es para que Excel lea los acentos como UTF-8.
    const blob = new Blob(['\ufeff' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'truckdash-logbook.csv';
    a.click();
    URL.revokeObjectURL(url);
    boton.disabled = false;
  }

  // ----------------------------------------------------------- perfil publico
  function pintarPublico() {
    const p = perfilPublico;
    if (!p) return;
    $('displayName').textContent = p.user.username;
    pintarTitulo(p.user.title);
    pintarEmpresa(p.vtc);
    $('dashLabel').textContent = t('publicLabel');
    // Son las de otra persona: "Your stats" no va.
    const tituloStats = document.querySelector('#cardStats h2');
    tituloStats.setAttribute('data-i18n', 'statsTitlePublic');
    tituloStats.textContent = t('statsTitlePublic');
    $('memberSince').textContent = t('memberSince', fecha(p.user.creado));
    if (p.user.avatar_url) { $('avatar').src = p.user.avatar_url; $('avatar').hidden = false; }
    else $('avatar').hidden = true;
    totales = p.totals || [];
    resumen = p.stats || [];
    recientes = p.recent || [];
    logros = p.achievements || [];
    pintarCinta();
    pintarRecientes();
    $('cardRecent').hidden = false;
    pintarResumen();
    pintarLogros();
    document.title = p.user.username + ' \u2014 Truck Dash';
  }

  // Perfil de alguien que sigo (aceptado): se ve todo y los viajes se abren
  // con el recorrido (/follow/trip). Si no, el perfil publico de siempre.
  let perfilCompleto = false;
  let relacionPerfil = null;   // null = sin sesion

  async function cargarPublico() {
    document.documentElement.classList.add('publico');
    const mio = await pedir('/follow/user/' + encodeURIComponent(PERFIL));
    if (mio.ok && mio.datos.self) { location.href = location.pathname; return; }
    if (mio.ok) {
      relacionPerfil = mio.datos.relation || {};
      perfilCompleto = !!mio.datos.full;
      if (perfilCompleto || !mio.datos.public) {
        perfilPublico = perfilCompleto ? mio.datos
          : { user: mio.datos.user, totals: [], stats: [], recent: [], achievements: [] };
        pintarPublico();
        pintarSeguirPerfil();
        if (perfilCompleto && mio.datos.status) {
          $('profileLive').innerHTML = '';
          $('profileLive').appendChild(tarjetaVivo(mio.datos.status));
          $('cardProfileLive').hidden = false;
        }
        if (!perfilCompleto) {
          $('cardRecent').hidden = true;
          $('privateLocked').textContent = t('privateLocked', mio.datos.user.username);
          $('privateLocked').hidden = false;
        }
        mostrarVista('viewAccount');
        return;
      }
    } else if (mio.status === 404) {
      // no existe o hay un bloqueo: lo mismo que un perfil que no es publico
    }
    const { ok, status, datos } = await pedir('/public/' + encodeURIComponent(PERFIL));
    if (!ok) {
      $('loading').hidden = true;
      $('offline').hidden = false;
      $('offline').setAttribute('data-i18n', status === 404 ? 'publicNotFound' : 'offline');
      $('offline').textContent = t(status === 404 ? 'publicNotFound' : 'offline');
      return;
    }
    perfilPublico = datos;
    pintarPublico();
    pintarSeguirPerfil();
    mostrarVista('viewAccount');
  }

  // El boton Seguir del perfil de otro, segun la relacion.
  function pintarSeguirPerfil() {
    const caja = $('followBox');
    caja.innerHTML = '';
    caja.hidden = false;
    const nombre = perfilPublico && perfilPublico.user ? perfilPublico.user.username : PERFIL;
    if (relacionPerfil === null) {
      const a = document.createElement('a');
      a.className = 'btn';
      a.href = location.pathname;
      a.textContent = t('signInToFollow');
      caja.appendChild(a);
      return;
    }
    const recargar = () => { location.reload(); };
    const mio = relacionPerfil.following;
    if (!mio) {
      caja.appendChild(botonAccion(t('followBtn'), '/follow/request', nombre, recargar, false, 'primary'));
    } else if (mio === 'pending') {
      const e = document.createElement('span');
      e.className = 'estado';
      e.textContent = t('followStatePending');
      caja.appendChild(e);
      caja.appendChild(botonAccion(t('cancelRequest'), '/follow/unfollow', nombre, recargar, true));
    } else {
      const e = document.createElement('span');
      e.className = 'estado';
      e.textContent = t('followStateFollowing');
      caja.appendChild(e);
      caja.appendChild(botonAccion(t('unfollow'), '/follow/unfollow', nombre, recargar, true));
    }
    if (relacionPerfil.follows_me === 'pending') {
      const e = document.createElement('span');
      e.className = 'estado';
      e.textContent = t('followsYouPending', nombre);
      caja.appendChild(e);
      caja.appendChild(botonAccion(t('accept'), '/follow/accept', nombre, recargar, false, 'primary'));
    } else if (relacionPerfil.follows_me === 'accepted') {
      const e = document.createElement('span');
      e.className = 'estado';
      e.textContent = t('followsYou');
      caja.appendChild(e);
    }
  }

  // ------------------------------------------------------------- seguir
  // Un boton que llama a /follow/<accion> con el nombre. Los que cortan algo
  // (dejar de seguir, sacar, bloquear) piden un segundo toque.
  function botonAccion(texto, ruta, nombre, despues, confirmar, clase) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small' + (clase ? ' ' + clase : '');
    b.textContent = texto;
    let armado = false;
    b.addEventListener('click', async () => {
      if (confirmar && !armado) {
        armado = true;
        b.textContent = t('sureAgain');
        setTimeout(() => { armado = false; b.textContent = texto; }, 4000);
        return;
      }
      b.disabled = true;
      const r = await pedir(ruta, { method: 'POST', body: { username: nombre } });
      b.disabled = false;
      if (!r.ok) { avisar(t(r.datos.error || 'offline'), 'error'); return; }
      despues(r);
    });
    return b;
  }

  // "hace 3 minutos", en el idioma de la pantalla.
  function hace(iso) {
    if (!iso) return '';
    const s = (Date.parse(iso) - Date.now()) / 1000;
    const unidades = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    try {
      const fmt = new Intl.RelativeTimeFormat(idioma, { numeric: 'auto' });
      for (const [u, seg] of unidades) {
        if (Math.abs(s) >= seg) return fmt.format(Math.round(s / seg), u);
      }
      return fmt.format(0, 'minute');
    } catch (e) { return fecha(iso); }
  }

  function avatarDe(p) {
    if (!p.avatar_url) {
      const letra = document.createElement('span');
      letra.className = 'letra';
      letra.setAttribute('aria-hidden', 'true');
      letra.textContent = (p.username || '?').charAt(0);
      return letra;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.src = p.avatar_url;
    return img;
  }

  function linkAPerfil(p) {
    const a = document.createElement('a');
    a.className = 'nombre';
    a.href = '/account/?u=' + encodeURIComponent(p.username);
    a.textContent = p.username;
    return a;
  }

  function rutaDe(x) {
    return [x.city_src || '?', x.city_dst || '?'].join(' \u2192 ');
  }

  // Tarjeta del estado en vivo: manejando (ruta, ciudad cercana, mapita) o
  // cuando manejo por ultima vez.
  function tarjetaVivo(p) {
    const caja = document.createElement('div');
    caja.className = 'vivo';
    const cabeza = document.createElement('div');
    cabeza.className = 'cabeza';
    cabeza.appendChild(avatarDe(p));
    cabeza.appendChild(linkAPerfil(p));
    if (p.title) {
      const tit = document.createElement('span');
      tit.className = 'titulo-usuario';
      tit.textContent = p.title;
      cabeza.appendChild(tit);
    }
    caja.appendChild(cabeza);
    const linea = document.createElement('p');
    linea.className = 'linea-estado' + (p.driving ? ' manejando' : ' muted');
    if (p.driving && p.trip) {
      const partes = [t('liveDriving') + ': ' + rutaDe(p.trip)];
      if (p.near && p.near.city) partes.push(t('liveNear', p.near.city + (p.near.region ? ', ' + p.near.region : '')));
      partes.push(hace(p.last_seen));
      linea.textContent = partes.join(' \u00b7 ');
    } else {
      linea.textContent = p.last_seen ? t('liveLast', hace(p.last_seen)) : t('liveNever');
    }
    caja.appendChild(linea);
    if (p.driving && p.route && p.route.length > 1) {
      const dibujo = dibujarRecorrido([p.route]);
      if (dibujo) {
        const ultimo = p.route[p.route.length - 1];
        const punto = document.createElementNS(SVG_NS, 'circle');
        punto.setAttribute('cx', ultimo[0]);
        punto.setAttribute('cy', ultimo[1]);
        // El mapita esta en coordenadas del juego: el radio, relativo al
        // tamano del recorrido, para que se vea igual en uno corto o largo.
        const vb = (dibujo.getAttribute('viewBox') || '').split(' ').map(Number);
        punto.setAttribute('r', String(Math.max(vb[2] || 0, vb[3] || 0) * 0.035 || 6));
        punto.setAttribute('class', 'aqui');
        dibujo.appendChild(punto);
        caja.appendChild(dibujo);
      }
    }
    return caja;
  }

  let seguirCargando = false;
  async function traerSeguir() {
    if (seguirCargando) return;
    seguirCargando = true;
    const [listas, vivos, feed] = await Promise.all([pedir('/follow'), pedir('/follow/status'), pedir('/follow/feed')]);
    seguirCargando = false;
    if (listas.ok) pintarListas(listas.datos);
    if (vivos.ok) pintarVivos(vivos.datos.people || []);
    if (feed.ok) pintarFeed(feed.datos.events || []);
  }

  function filaPersona(p, botones) {
    const li = document.createElement('li');
    li.appendChild(avatarDe(p));
    li.appendChild(linkAPerfil(p));
    const acciones = document.createElement('span');
    acciones.className = 'acciones-fila';
    botones.forEach((b) => acciones.appendChild(b));
    li.appendChild(acciones);
    return li;
  }

  function pintarLista(id, gente, botones) {
    const ul = $(id);
    ul.innerHTML = '';
    if (!gente.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = t('listEmpty');
      ul.appendChild(li);
      return;
    }
    gente.forEach((p) => ul.appendChild(filaPersona(p, botones(p))));
  }

  function pintarListas(d) {
    const otra = () => traerSeguir();
    const pedidos = d.requests || [];
    $('cardRequests').hidden = !pedidos.length;
    pintarBadge(pedidos.length);
    pintarLista('requestsList', pedidos, (p) => [
      botonAccion(t('accept'), '/follow/accept', p.username, otra, false, 'primary'),
      botonAccion(t('reject'), '/follow/reject', p.username, otra, false),
      botonAccion(t('block'), '/follow/block', p.username, otra, true)]);
    pintarLista('followingList', d.following || [], (p) => [
      botonAccion(t('unfollow'), '/follow/unfollow', p.username, otra, true)]);
    pintarLista('followersList', d.followers || [], (p) => [
      botonAccion(t('removeFollower'), '/follow/reject', p.username, otra, true),
      botonAccion(t('block'), '/follow/block', p.username, otra, true)]);
    pintarLista('outgoingList', d.outgoing || [], (p) => [
      botonAccion(t('cancelRequest'), '/follow/unfollow', p.username, otra, false)]);
    pintarLista('blockedList', d.blocked || [], (p) => [
      botonAccion(t('unblock'), '/follow/unblock', p.username, otra, false)]);
  }

  function pintarBadge(n) {
    const b = $('followBadge');
    b.textContent = n ? String(n) : '';
    b.hidden = !n;
  }

  function pintarVivos(gente) {
    const caja = $('liveList');
    caja.innerHTML = '';
    $('liveEmpty').hidden = gente.length > 0;
    gente.forEach((p) => caja.appendChild(tarjetaVivo(p)));
  }

  function pintarFeed(eventos) {
    const ul = $('feedList');
    ul.innerHTML = '';
    $('feedEmpty').hidden = eventos.length > 0;
    eventos.forEach((e) => {
      const li = document.createElement('li');
      li.appendChild(avatarDe(e.user));
      // Entregas, inicios y cancelados llevan a la pagina del viaje.
      const texto = document.createElement(e.trip_id ? 'a' : 'span');
      if (e.trip_id) {
        texto.className = 'a-viaje';
        texto.href = linkDeViaje(e.trip_id);
      }
      const nombre = e.user.username;
      let frase = '';
      let meta = '';
      if (e.type === 'delivered') {
        frase = t('feedDelivered', nombre, rutaDe(e));
        meta = [e.distance_km ? distancia(e.distance_km) : '', e.on_time ? t('statsOnTime') : ''].filter(Boolean).join(' \u00b7 ');
      } else if (e.type === 'started') {
        frase = t('feedStarted', nombre, rutaDe(e));
      } else if (e.type === 'cancelled') {
        frase = t('feedCancelled', nombre, rutaDe(e));
      } else if (e.type === 'achievement') {
        frase = t('feedAchievement', nombre, datosDeLogro({ id: e.achievement })[1]);
      }
      texto.textContent = frase;
      li.appendChild(texto);
      if (meta) {
        const m = document.createElement('span');
        m.className = 'meta';
        m.textContent = meta;
        li.appendChild(m);
      }
      const cuando = document.createElement('span');
      cuando.className = 'cuando';
      cuando.textContent = hace(e.at);
      li.appendChild(cuando);
      ul.appendChild(li);
    });
  }

  async function seguirPorNombre(ev) {
    ev.preventDefault();
    const nombre = $('followInput').value.trim();
    if (!nombre) return;
    const msg = $('followMsg');
    const r = await pedir('/follow/request', { method: 'POST', body: { username: nombre } });
    msg.hidden = false;
    if (r.ok) {
      const quien = (r.datos.user && r.datos.user.username) || nombre;
      msg.textContent = r.datos.status === 'accepted' ? t('followAlready', quien) : t('followSent', quien);
      $('followInput').value = '';
      traerSeguir();
    } else {
      msg.textContent = t({ no_existe: 'followNotFound', demasiadas_solicitudes: 'followTooMany' }[r.datos.error] || r.datos.error || 'offline');
    }
  }

  // ------------------------------------------------------------- paginas
  // Resumen, logbook y ajustes, cada una con su #hash: el link a
  // /account/#logbook abre ahi y el boton de atras del navegador anda.
  const PAGINAS = { overview: 'pageOverview', logbook: 'pageLogbook', map: 'pageMap', wrapped: 'pageWrapped',
                    achievements: 'pageAchievements', following: 'pageFollowing',
                    settings: 'pageSettings' };
  let logbookPedido = false;

  function paginaDelHash() {
    const h = (location.hash || '').replace('#', '');
    return PAGINAS[h] ? h : 'overview';
  }

  function mostrarPagina() {
    const actual = paginaDelHash();
    // Fuera del resumen el saludo grande ocupaba un tercio del celular.
    document.documentElement.dataset.pagina = actual;
    Object.keys(PAGINAS).forEach((p) => { $(PAGINAS[p]).hidden = p !== actual; });
    document.querySelectorAll('#sideNav a').forEach((a) => {
      const es = a.getAttribute('data-pagina') === actual;
      a.classList.toggle('activo', es);
      if (es) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    // El logbook se pide recien cuando alguien lo abre: el resumen ya trae
    // los ultimos viajes y la mayoria no pasa de ahi.
    if (actual === 'logbook' && usuario && !logbookPedido) traerViajes(false);
    if (actual === 'following' && usuario) traerSeguir();
    if (actual === 'map' && usuario && !modoPublico) abrirMapa();
    if (actual === 'wrapped' && usuario && !modoPublico) abrirResumenAno();
    if (actual === 'settings' && usuario && !modoPublico) traerReportes();
  }

  // ---------------------------------------------- reportes de navegacion
  // Los que mando desde la app con la sesion abierta, con en que quedo cada
  // uno (GET /user/nav-reports). Sin ninguno la tarjeta no se ve. Los de
  // otros dispositivos sin sesion no estan: esos los avisa la app.
  const TIPO_REPORTE = { wrong_warning: 'navReportKindWrong', missing_warning: 'navReportKindMissing',
    road_name: 'navReportKindName', route: 'navReportKindRoute', voice: 'navReportKindVoice', other: 'navReportKindOther' };
  const ESTADO_REPORTE = { open: 'navReportStatusOpen', fixed: 'navReportStatusFixed',
    duplicate: 'navReportStatusDuplicate', wontfix: 'navReportStatusWontfix' };

  async function traerReportes() {
    const r = await pedir('/user/nav-reports');
    const lista = r.ok && Array.isArray(r.datos.reports) ? r.datos.reports : [];
    const ul = $('navReportsList');
    ul.textContent = '';
    lista.forEach((rep) => {
      const li = document.createElement('li');
      const texto = document.createElement('div');
      const cabeza = document.createElement('div');
      cabeza.textContent = `#${rep.id} · ${fechaCorta(rep.created_at)} · ${t(TIPO_REPORTE[rep.kind] || 'navReportKindOther')}`;
      texto.appendChild(cabeza);
      if (rep.description) {
        const desc = document.createElement('div');
        desc.className = 'muted small';
        desc.textContent = rep.description;
        texto.appendChild(desc);
      }
      const estado = document.createElement('span');
      estado.className = 'estado-reporte ' + (rep.status === 'fixed' ? 'arreglado' : rep.status === 'open' ? 'abierto' : 'cerrado');
      estado.textContent = t(ESTADO_REPORTE[rep.status] || 'navReportStatusOpen');
      li.appendChild(texto);
      li.appendChild(estado);
      ul.appendChild(li);
    });
    $('cardNavReports').hidden = !lista.length;
  }

  // ---------------------------------------------------- resumen del ano
  // El "Wrapped" de diciembre (/trips/wrapped): el ano en tarjetas grandes y
  // una imagen de 1080 x 1350 para compartir, como la del viaje. La pagina
  // existe todo el ano (#wrapped); el aviso en el resumen sale en diciembre
  // y enero, y en enero muestra el ano que termino.
  const VUELTA_AL_MUNDO_KM = 40075;
  const anoCache = {};
  let anoPedido = 0;

  function anoDelResumen(hoy) {
    const d = hoy || new Date();
    return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
  }

  function pintarAvisoAno() {
    const hoy = new Date();
    const caja = $('cardWrapped');
    // Solo con algo manejado: a una cuenta vacia no hay nada que mostrarle
    const hay = totales.some((x) => x.distance_km > 0) || resumen.length;
    caja.hidden = modoPublico || !hay || !(hoy.getMonth() === 11 || hoy.getMonth() === 0);
    if (!caja.hidden) $('wrappedBannerTitle').textContent = t('wrappedBanner', anoDelResumen(hoy));
  }

  // Todo lo del ano: el resumen y el mapa de cada juego que se manejo
  async function datosDelAno(ano) {
    if (anoCache[ano]) return anoCache[ano];
    const tz = -new Date().getTimezoneOffset();
    const r = await pedir('/trips/wrapped?year=' + ano + '&tz=' + tz);
    if (!r.ok) return null;
    const w = r.datos;
    w.mapas = {};
    for (const s of w.stats) {
      const m = await pedir('/trips/map?game=' + s.game + '&year=' + ano + '&tz=' + tz);
      if (m.ok) w.mapas[s.game] = m.datos.map;
    }
    anoCache[ano] = w;
    return w;
  }

  async function abrirResumenAno() {
    const sel = $('wrappedYear');
    if (!sel.options.length) {
      for (let a = new Date().getFullYear(); a >= 2026; a--) sel.add(new Option(String(a), String(a)));
      sel.value = String(Math.max(2026, anoDelResumen()));
      sel.addEventListener('change', abrirResumenAno);
      $('wrappedShare').addEventListener('click', compartirAno);
    }
    const ano = Number(sel.value);
    $('wrappedTitle').textContent = t('wrappedTitle', ano);
    const pedido = ++anoPedido;
    const caja = $('wrappedCards');
    if (!anoCache[ano]) {
      caja.innerHTML = '';
      const espera = document.createElement('p');
      espera.className = 'muted';
      espera.textContent = t('mapLoading');
      caja.appendChild(espera);
    }
    const w = await datosDelAno(ano);
    if (pedido !== anoPedido) return;
    if (!w) { caja.textContent = t('mapFailed'); return; }
    pintarResumenAno(w);
  }

  function tarjetaAno(titulo, extra) {
    const c = document.createElement('section');
    c.className = 'ano-tarjeta' + (extra ? ' ' + extra : '');
    if (titulo) {
      const h = document.createElement('h3');
      h.textContent = titulo;
      c.appendChild(h);
    }
    return c;
  }

  function datoAno(rotulo, valor) {
    if (valor == null || valor === '') return null;
    const fila = document.createElement('div');
    fila.className = 'ano-dato';
    const s = document.createElement('span');
    s.textContent = rotulo;
    const b = document.createElement('b');
    b.textContent = valor;
    fila.append(s, b);
    return fila;
  }

  // Los numeros que se juntan entre juegos (km, horas, entregas) y el juego
  // principal (el mas manejado) para los favoritos y los records.
  function cuentasDelAno(w) {
    const suma = (lista, campo) => lista.reduce((a, x) => a + (x[campo] || 0), 0);
    const principal = w.stats[0] || null;
    const regiones = Object.entries(w.mapas || {}).map(([juego, m]) => ({ juego, n: m.regions.length }));
    return {
      km: suma(w.totals, 'distance_km'),
      horas: suma(w.totals, 'real_hours'),
      entregas: suma(w.stats, 'delivered'),
      aTiempo: suma(w.stats, 'on_time'),
      tarde: suma(w.stats, 'late'),
      principal,
      regiones,
    };
  }

  function nombreDeMes(m, largo) {
    return new Date(Date.UTC(2026, m - 1, 15)).toLocaleDateString(idioma, { month: largo ? 'long' : 'narrow', timeZone: 'UTC' });
  }

  function pintarResumenAno(w) {
    const caja = $('wrappedCards');
    caja.innerHTML = '';
    const c = cuentasDelAno(w);
    $('wrappedShare').hidden = !(c.km > 0 || w.stats.length);
    if (!(c.km > 0 || w.stats.length)) {
      const vacio = tarjetaAno(null, 'ancha');
      vacio.textContent = t('wrappedEmpty', w.year);
      caja.appendChild(vacio);
      return;
    }

    // Lo manejado: km, la vuelta al mundo y las horas
    const kmCaja = tarjetaAno(t('wrappedDriven'), 'ancha destacada');
    const grande = document.createElement('div');
    grande.className = 'ano-grande';
    const partes = (distancia(c.km) || '').split(' ');
    grande.textContent = partes[0];
    const unidad = document.createElement('small');
    unidad.textContent = partes.slice(1).join(' ');
    grande.appendChild(unidad);
    kmCaja.appendChild(grande);
    const sub = document.createElement('p');
    sub.className = 'ano-sub';
    const vueltas = c.km / VUELTA_AL_MUNDO_KM;
    sub.textContent = [vueltas >= 0.1 ? t('wrappedEarth', numero(vueltas, 1)) : null,
      c.horas ? t('wrappedHours', duracion(c.horas)) : null].filter(Boolean).join(' · ');
    kmCaja.appendChild(sub);
    caja.appendChild(kmCaja);

    // Dias y rachas
    const dias = tarjetaAno(t('wrappedDaysTitle'));
    [datoAno(t('wrappedDaysDriven'), numero(w.days_driven)),
     datoAno(t('wrappedStreak'), w.longest_streak ? t('wrappedDaysN', w.longest_streak) : null),
     datoAno(t('wrappedBestDay'), w.best_day ? fechaCorta(w.best_day.date + 'T12:00:00') + ' · ' + distancia(w.best_day.distance_km) : null)]
      .forEach((x) => sumar(dias, x));
    caja.appendChild(dias);

    // Entregas y plata, por juego (dos economias no se suman)
    const trabajos = tarjetaAno(t('wrappedJobsTitle'));
    sumar(trabajos, datoAno(t('wrappedDeliveries'), numero(c.entregas)));
    if (c.aTiempo + c.tarde > 0) sumar(trabajos, datoAno(t('wrappedOnTime'), numero(Math.round(c.aTiempo / (c.aTiempo + c.tarde) * 100)) + ' %'));
    w.stats.forEach((s) => {
      const m = (s.money || []).slice().sort((a, b) => b.revenue - a.revenue)[0];
      if (m && m.revenue) sumar(trabajos, datoAno(t('wrappedEarned') + ' · ' + s.game.toUpperCase(), plata(m.revenue, m.currency)));
    });
    if (w.first_trip) {
      sumar(trabajos, datoAno(t('wrappedFirstTrip'),
        [w.first_trip.city_src, w.first_trip.city_dst].filter(Boolean).join(' → ') || fechaCorta(w.first_trip.started_at)));
    }
    caja.appendChild(trabajos);

    // El mapa del ano del juego principal, dibujado como en la imagen
    const juegoMapa = c.principal && w.mapas[c.principal.game] ? c.principal.game : Object.keys(w.mapas)[0];
    const mapa = juegoMapa ? w.mapas[juegoMapa] : null;
    if (mapa && mapa.lines.length) {
      const m = tarjetaAno(t('wrappedMapTitle'), 'ancha ano-mapa');
      const lienzo = document.createElement('canvas');
      lienzo.width = 1200;
      lienzo.height = 620;
      // Grosor 5 como en la imagen: en el celular el canvas se achica a un
      // tercio y con menos los nombres no se leian
      dibujarMapaAno(lienzo.getContext('2d'), { x: 0, y: 0, w: 1200, h: 620 }, mapa, 5);
      lienzo.setAttribute('role', 'img');
      lienzo.setAttribute('aria-label', t('wrappedMapTitle'));
      m.appendChild(lienzo);
      const regiones = c.regiones.filter((r) => r.n).map((r) =>
        t(r.juego === 'ats' ? 'wrappedStates' : 'wrappedCountries', r.n)).join(' · ');
      if (regiones) {
        const p = document.createElement('p');
        p.className = 'ano-sub';
        p.textContent = regiones;
        m.appendChild(p);
      }
      const ir = document.createElement('a');
      ir.className = 'btn chico';
      ir.href = '#map';
      ir.textContent = t('wrappedMapLink');
      ir.addEventListener('click', () => {
        // Las opciones se arman la primera vez que se abre el mapa: antes
        // de elegir, que existan.
        armarFiltrosMapa();
        $('mapGame').value = juegoMapa;
        $('mapYear').value = String(w.year);
      });
      m.appendChild(ir);
      caja.appendChild(m);
    }

    // Favoritos y records del juego principal
    const p = c.principal;
    if (p) {
      const top = p.top || {};
      const fav = tarjetaAno(t('wrappedFavTitle'));
      const ruta = top.city_pairs && top.city_pairs[0];
      [datoAno(t('tripTruck'), top.trucks && top.trucks[0] && top.trucks[0].name),
       datoAno(t('tripCargo'), top.cargo && top.cargo[0] && top.cargo[0].name),
       datoAno(t('wrappedFavCity'), top.cities && top.cities[0] && top.cities[0].name),
       datoAno(t('wrappedFavRoute'), ruta ? ruta.from + ' → ' + ruta.to : null)]
        .forEach((x) => sumar(fav, x));
      if (fav.children.length > 1) caja.appendChild(fav);
      const r = p.records || {};
      const rec = listaRecords([
        p.longest ? [t('statsLongest'), distancia(p.longest.distance_km), p.longest] : null,
        r.best_pay ? [t('recBestPay'), plata(r.best_pay.value, r.best_pay.currency), r.best_pay] : null,
        r.heaviest ? [t('recHeaviest'), [masa(r.heaviest.value), r.heaviest.cargo].filter(Boolean).join(' · '), r.heaviest] : null,
      ]);
      if (rec) {
        const recCaja = tarjetaAno(null);
        recCaja.appendChild(rec);
        caja.appendChild(recCaja);
      }
    }

    // Mes a mes
    const maximo = Math.max(...w.months.map((m) => m.distance_km));
    if (maximo > 0) {
      const meses = tarjetaAno(t('wrappedMonthsTitle'), 'ancha');
      const barras = document.createElement('div');
      barras.className = 'ano-meses';
      const etiquetas = document.createElement('div');
      etiquetas.className = 'ano-meses-etiquetas';
      const mejor = w.months.reduce((a, m) => (m.distance_km > a.distance_km ? m : a));
      w.months.forEach((m) => {
        const b = document.createElement('div');
        b.style.height = Math.max(1.5, m.distance_km / maximo * 100) + '%';
        if (m === mejor) b.className = 'mejor';
        b.title = nombreDeMes(m.month, true) + ': ' + distancia(m.distance_km);
        barras.appendChild(b);
        const e = document.createElement('span');
        e.textContent = nombreDeMes(m.month, false);
        etiquetas.appendChild(e);
      });
      meses.append(barras, etiquetas);
      const sub2 = document.createElement('p');
      sub2.className = 'ano-sub';
      sub2.textContent = t('wrappedBestMonth', nombreDeMes(mejor.month, true), distancia(mejor.distance_km));
      meses.appendChild(sub2);
      caja.appendChild(meses);
    }

    // Logros del ano
    if (w.achievements.length) {
      const logrosCaja = tarjetaAno(t('wrappedAch', w.achievements.length), 'ancha');
      const grilla = document.createElement('div');
      grilla.className = 'logros';
      w.achievements.forEach((l) => grilla.appendChild(tarjetaLogro(l)));
      logrosCaja.appendChild(grilla);
      caja.appendChild(logrosCaja);
    }
  }

  // Los recorridos del ano en el canvas, en Mercator (como el mapa de la
  // cuenta), sin el mapa del juego de fondo: en una imagen se lee igual y no
  // depende de bajar tiles. Encuadre en todo lo manejado.
  function dibujarMapaAno(ctx, caja, mapa, grosor) {
    ctx.save();
    redondeado(ctx, caja.x, caja.y, caja.w, caja.h, 24);
    ctx.fillStyle = '#14171c';
    ctx.fill();
    ctx.clip();
    const merc = (p) => [p[0], -Math.log(Math.tan(Math.PI / 4 + p[1] * Math.PI / 360)) * 180 / Math.PI];
    const lineas = mapa.lines.map((l) => l.map(merc));
    const ciudades = mapa.cities.map((ci) => ({ p: merc(ci.lnglat), n: ci.visits, nombre: ci.name }));
    const todos = lineas.flat().concat(ciudades.map((ci) => ci.p));
    if (!todos.length) { ctx.restore(); return; }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    todos.forEach((p) => {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    });
    const aire = caja.w * 0.07;
    const escala = Math.min((caja.w - 2 * aire) / ((maxX - minX) || 1), (caja.h - 2 * aire) / ((maxY - minY) || 1));
    const ox = caja.x + caja.w / 2 - ((minX + maxX) / 2) * escala;
    const oy = caja.y + caja.h / 2 - ((minY + maxY) / 2) * escala;
    const X = (p) => ox + p[0] * escala, Y = (p) => oy + p[1] * escala;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,138,61,0.9)';
    ctx.lineWidth = grosor;
    lineas.forEach((l) => {
      if (l.length < 2) return;
      ctx.beginPath();
      l.forEach((p, k) => (k ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
      ctx.stroke();
    });
    // Las ciudades mas visitadas, con su nombre (las cinco primeras)
    ciudades.forEach((ci, i) => {
      const r = grosor * 1.6 + Math.min(ci.n, 20) * grosor * 0.12;
      ctx.beginPath();
      ctx.arc(X(ci.p), Y(ci.p), r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = grosor * 0.6;
      ctx.strokeStyle = '#ff8a3d';
      ctx.stroke();
      if (i < 5) {
        ctx.font = `600 ${Math.round(grosor * 5.5)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.fillStyle = '#c6ccd4';
        ctx.textBaseline = 'middle';
        ctx.fillText(ci.nombre, X(ci.p) + r + grosor * 2, Y(ci.p));
        ctx.textBaseline = 'alphabetic';
      }
    });
    ctx.restore();
  }

  async function compartirAno() {
    const boton = $('wrappedShare');
    const ano = Number($('wrappedYear').value);
    const w = anoCache[ano];
    if (!w) return;
    boton.disabled = true;
    try {
      const lienzo = await tarjetaDelAno(w);
      const blob = await new Promise((ok) => lienzo.toBlob(ok, 'image/png'));
      const archivo = new File([blob], 'truckdash-' + ano + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], text: 'trucksim-dash.com' });
        } catch (err) {
          if (!err || err.name !== 'AbortError') descargar(blob, archivo.name);
        }
      } else {
        descargar(blob, archivo.name);
      }
    } catch (err) {
      avisar(t('error'), 'bad');
    } finally {
      boton.disabled = false;
    }
  }

  async function tarjetaDelAno(w) {
    const c = cuentasDelAno(w);
    const lienzo = document.createElement('canvas');
    lienzo.width = TARJETA_W;
    lienzo.height = TARJETA_H;
    const ctx = lienzo.getContext('2d');
    const fuente = (peso, tam) => `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const M = 60, ANCHO = TARJETA_W - 2 * M;

    const fondo = ctx.createLinearGradient(0, 0, TARJETA_W, TARJETA_H);
    fondo.addColorStop(0, '#1a2130');
    fondo.addColorStop(1, '#0b0d10');
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, TARJETA_W, TARJETA_H);

    // Encabezado: logo y el ano
    const logo = await cargarImagen('/app/assets/logo.svg');
    if (logo) ctx.drawImage(logo, M, 52, 52, 52);
    ctx.font = fuente(700, 38);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f3f5';
    ctx.fillText('Truck', M + 66, 79);
    ctx.fillStyle = '#3b9eff';
    ctx.fillText('Dash', M + 66 + ctx.measureText('Truck ').width, 79);
    ctx.font = fuente(800, 34);
    const anoTxt = String(w.year);
    const wAno = ctx.measureText(anoTxt).width + 36;
    redondeado(ctx, TARJETA_W - M - wAno, 56, wAno, 48, 12);
    ctx.fillStyle = 'rgba(255,138,61,0.2)';
    ctx.fill();
    ctx.fillStyle = '#ff8a3d';
    ctx.textAlign = 'center';
    ctx.fillText(anoTxt, TARJETA_W - M - wAno / 2, 81);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Titulo y lo manejado
    textoAjustado(ctx, t('wrappedShareTitle', w.year), ANCHO, 60, 34, 800, '#ffffff', M, 190);
    const kmTxt = distancia(c.km) || '';
    textoAjustado(ctx, kmTxt, ANCHO, 120, 60, 800, '#ff8a3d', M, 320);
    const vueltas = c.km / VUELTA_AL_MUNDO_KM;
    const lineaKm = [t('wrappedDriven'), vueltas >= 0.1 ? t('wrappedEarth', numero(vueltas, 1)) : null].filter(Boolean).join(' · ');
    textoAjustado(ctx, lineaKm, ANCHO, 32, 22, 500, '#9aa4b2', M, 372);

    // El mapa del ano
    const juegoMapa = c.principal && w.mapas[c.principal.game] ? c.principal.game : Object.keys(w.mapas)[0];
    const caja = { x: M, y: 410, w: ANCHO, h: 520 };
    if (juegoMapa && w.mapas[juegoMapa].lines.length) {
      dibujarMapaAno(ctx, caja, w.mapas[juegoMapa], 5);
    } else {
      redondeado(ctx, caja.x, caja.y, caja.w, caja.h, 24);
      ctx.fillStyle = '#14171c';
      ctx.fill();
    }

    // Seis numeros. Los paises o estados, del juego del mapa: los dos
    // juntos no entraban en la columna.
    const regiones = c.regiones.filter((r) => r.n && r.juego === juegoMapa).map((r) =>
      t(r.juego === 'ats' ? 'wrappedStates' : 'wrappedCountries', r.n)).join(' · ');
    const camion = c.principal && c.principal.top && c.principal.top.trucks && c.principal.top.trucks[0];
    const datos = [
      [t('wrappedHoursLabel'), c.horas ? duracion(c.horas) : '-'],
      [t('wrappedDeliveries'), numero(c.entregas)],
      [t('wrappedDaysDriven'), numero(w.days_driven)],
      [t('wrappedStreak'), w.longest_streak ? t('wrappedDaysN', w.longest_streak) : '-'],
      [t('wrappedRegions'), regiones || '-'],
      [t('tripTruck'), camion ? camion.name : '-'],
    ];
    const colW = ANCHO / 3;
    ctx.textBaseline = 'alphabetic';
    datos.forEach(([etq, valor], i) => {
      const x = M + (i % 3) * colW, y = 1000 + Math.floor(i / 3) * 120;
      textoAjustado(ctx, String(etq).toUpperCase(), colW - 24, 24, 16, 600, '#9aa4b2', x, y);
      textoAjustado(ctx, String(valor), colW - 24, 40, 22, 700, '#f2f3f5', x, y + 48);
    });

    // Pie
    ctx.font = fuente(500, 28);
    ctx.fillStyle = '#9aa4b2';
    if (usuario && usuario.username) ctx.fillText('@' + usuario.username, M, TARJETA_H - 60);
    ctx.font = fuente(700, 30);
    ctx.fillStyle = '#3b9eff';
    ctx.textAlign = 'right';
    ctx.fillText('trucksim-dash.com', TARJETA_W - M, TARJETA_H - 60);
    ctx.textAlign = 'left';
    return lienzo;
  }

  // ------------------------------------------------------ mapa de todo
  // Todos los recorridos de un juego encima del mapa del juego (/trips/map,
  // que ya los manda en lng/lat). MapLibre y pmtiles son los de la app
  // (../app/vendor) y se cargan recien al abrir esta pagina: la cuenta sin
  // ellos pesa 160 KB y ellos 900. Los tiles son los mismos de R2 que usa el
  // GPS, con un estilo minimo: rutas en gris, nombres, y lo manejado encima.
  const MAPA_R2 = 'https://maps.trucksim-dash.com';
  const MAPA_VENDOR = '../app/vendor/';
  // Los glifos de los nombres, del propio sitio como en la app (localGlyphs)
  const MAPA_GLIFOS = new Set(['0-255', '256-511', '512-767', '768-1023', '1024-1279', '7680-7935', '8192-8447']);
  const MAPA_COLOR = '#ff8a3d';
  let mapaLibs = null;
  let mapaMl = null;
  let mapaListo = false;
  let mapaJuegoCargado = null;
  let mapaPedido = 0;
  const mapaCache = {};

  function cargarScript(src) {
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => mal(new Error(src));
      document.head.appendChild(s);
    });
  }

  function cargarLibsMapa() {
    if (!mapaLibs) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = MAPA_VENDOR + 'maplibre-gl-5.24.0.css';
      document.head.appendChild(css);
      // variants.js por MAP_DATA_VERSION: el ?v= de los tiles, como en la app
      mapaLibs = Promise.all([MAPA_VENDOR + 'maplibre-gl-5.24.0.js', MAPA_VENDOR + 'pmtiles-4.5.0.js', '../app/variants.js']
        .map(cargarScript))
        .then(() => { maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile); });
      mapaLibs.catch(() => { mapaLibs = null; });
    }
    return mapaLibs;
  }

  function hayWebgl() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }

  function avisoMapa(texto) {
    const lienzo = $('mapCanvas');
    let aviso = lienzo.querySelector('.mapa-aviso');
    if (!texto) { if (aviso) aviso.remove(); return; }
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.className = 'mapa-aviso';
      lienzo.appendChild(aviso);
    }
    aviso.textContent = texto;
  }

  function estiloMapa(juego) {
    const v = (typeof MAP_DATA_VERSION !== 'undefined' && MAP_DATA_VERSION[juego]) || '';
    // tipos: los de ROAD_LAYER_TYPES de app/pure.js (que esta pagina no carga); 'unknown'
    // es una calle con carriles propios de un mod, y va con las locales.
    const capa = (tipos, extra) => Object.assign({ source: 'vec', 'source-layer': juego }, extra,
      { filter: ['all', ['==', ['get', 'type'], 'road'], ['in', ['get', 'roadType'], ['literal', tipos]]] });
    const ancho = (a, b) => ['interpolate', ['linear'], ['zoom'], 4, a, 10, b];
    return {
      version: 8,
      glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
      sources: { vec: { type: 'vector', url: `pmtiles://${MAPA_R2}/vector/${juego}.pmtiles?v=${v}` } },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#1b1e23' } },
        capa(['local', 'unknown'], { id: 'road-local', type: 'line', paint: { 'line-color': '#363b43', 'line-width': ancho(0.4, 1.2) } }),
        capa(['divided'], { id: 'road-divided', type: 'line', paint: { 'line-color': '#444a53', 'line-width': ancho(0.6, 1.8) } }),
        capa(['freeway'], { id: 'road-freeway', type: 'line', paint: { 'line-color': '#545b65', 'line-width': ancho(0.8, 2.4) } }),
        { id: 'country-label', type: 'symbol', source: 'vec', 'source-layer': juego, maxzoom: 8,
          filter: ['==', ['get', 'type'], 'country'],
          layout: { 'text-field': ['get', 'name'], 'text-size': 12 },
          paint: { 'text-color': '#7d8693', 'text-halo-color': '#000', 'text-halo-width': 1 } },
        { id: 'city-label', type: 'symbol', source: 'vec', 'source-layer': juego, minzoom: 5,
          filter: ['==', ['get', 'type'], 'city'],
          layout: { 'text-field': ['get', 'name'], 'text-size': 11 },
          paint: { 'text-color': '#c6ccd4', 'text-halo-color': '#000', 'text-halo-width': 1.2 } },
      ],
    };
  }

  // Las del mapa de todo lo manejado y el de la pagina de un viaje.
  function opcionesMapa(contenedor, juego) {
    return {
      container: contenedor, style: estiloMapa(juego), center: juego === 'ats' ? [-105, 39] : [10, 50], zoom: 4,
      // Los tiles del juego empiezan en el zoom 4: mas lejos el mapa queda
      // vacio (pasaba en el celular, con toda Europa en 330 px de ancho)
      minZoom: 4,
      attributionControl: false, transformRequest: glifosLocales,
      // En el celular, un dedo hace scroll de la pagina y dos mueven el mapa
      cooperativeGestures: true, dragRotate: false, pitchWithRotate: false,
      // Para poder guardar la imagen del mapa (resumen del ano). Desde
      // MapLibre 5 va adentro de canvasContextAttributes: suelto se ignora.
      canvasContextAttributes: { preserveDrawingBuffer: true },
    };
  }

  function glifosLocales(url, tipo) {
    if (tipo !== 'Glyphs') return undefined;
    const m = /\/font\/([^/]+)\/(\d+-\d+)\.pbf/.exec(url);
    if (!m || !decodeURIComponent(m[1]).startsWith('Open Sans Regular') || !MAPA_GLIFOS.has(m[2])) return undefined;
    return { url: new URL(MAPA_VENDOR + 'glyphs-open-sans-omt2/' + m[2] + '.pbf', location.href).href };
  }

  function armarFiltrosMapa() {
    const juegos = $('mapGame');
    if (!juegos.options.length) {
      // Primero el juego con mas viajes del resumen; si no hay, ETS2
      const conViajes = resumen.slice().sort((a, b) => (b.trips || 0) - (a.trips || 0)).map((s) => s.game);
      const orden = conViajes.concat(['ets2', 'ats'].filter((g) => !conViajes.includes(g)));
      orden.forEach((g) => juegos.add(new Option(g === 'ats' ? 'ATS' : 'ETS2', g)));
      juegos.addEventListener('change', abrirMapa);
      $('mapYear').addEventListener('change', abrirMapa);
    }
    // Los anos desde que existen las cuentas (2026) hasta el actual
    const anos = $('mapYear');
    const elegido = anos.value;
    anos.innerHTML = '';
    anos.add(new Option(t('mapAllYears'), ''));
    for (let a = new Date().getFullYear(); a >= 2026; a--) anos.add(new Option(String(a), String(a)));
    anos.value = elegido;
  }

  function pintarDatosMapa(datos, juego) {
    const m = datos.map;
    $('mapSummary').textContent = m.trips ? t('mapStats', m.trips, m.cities.length) : t('mapEmpty');
    const titulo = $('mapRegionsTitle');
    const regiones = $('mapRegions');
    regiones.innerHTML = '';
    titulo.hidden = !m.regions.length;
    titulo.textContent = t(juego === 'ats' ? 'mapStates' : 'mapCountries');
    m.regions.forEach((r) => {
      const chip = document.createElement('span');
      chip.textContent = r.name || r.token;
      const b = document.createElement('b');
      b.textContent = numero(r.trips);
      chip.appendChild(b);
      regiones.appendChild(chip);
    });
    if (!mapaMl || !mapaListo) return;
    const lineas = { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: m.lines } };
    const ciudades = { type: 'FeatureCollection', features: m.cities.map((c) => ({
      type: 'Feature', properties: { n: c.visits }, geometry: { type: 'Point', coordinates: c.lnglat } })) };
    mapaMl.getSource('viajes').setData(lineas);
    mapaMl.getSource('ciudades').setData(ciudades);
    // Encuadre en todo lo manejado; sin viajes, el mapa entero del juego
    const puntos = m.lines.flat().concat(m.cities.map((c) => c.lnglat));
    if (puntos.length) {
      const caja = puntos.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])],
        [Infinity, Infinity, -Infinity, -Infinity]);
      const margen = mapaMl.getContainer().clientWidth < 500 ? 16 : 40;
      mapaMl.fitBounds([[caja[0], caja[1]], [caja[2], caja[3]]], { padding: margen, maxZoom: 9, duration: 0 });
    } else {
      mapaMl.fitBounds(juego === 'ats' ? [[-125, 25], [-93, 50]] : [[-10, 36], [32, 64]], { padding: 20, duration: 0 });
    }
  }

  async function abrirMapa() {
    armarFiltrosMapa();
    const juego = $('mapGame').value;
    const ano = $('mapYear').value;
    const pedido = ++mapaPedido;
    if (!hayWebgl()) { avisoMapa(t('mapNoWebgl')); return; }
    if (!mapaMl) avisoMapa(t('mapLoading'));
    try {
      await cargarLibsMapa();
    } catch (e) { avisoMapa(t('mapFailed')); return; }
    if (pedido !== mapaPedido) return;
    if (!mapaMl || mapaJuegoCargado !== juego) {
      if (mapaMl) mapaMl.remove();
      mapaListo = false;
      mapaJuegoCargado = juego;
      mapaMl = new maplibregl.Map(opcionesMapa('mapCanvas', juego));
      mapaMl.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      const cargado = new Promise((ok) => mapaMl.once('load', ok));
      await cargado;
      if (pedido !== mapaPedido) return;
      mapaMl.addSource('viajes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      mapaMl.addSource('ciudades', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      mapaMl.addLayer({ id: 'viajes', type: 'line', source: 'viajes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': MAPA_COLOR, 'line-opacity': 0.85,
                 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.6, 10, 3.5] } }, 'country-label');
      mapaMl.addLayer({ id: 'ciudades', type: 'circle', source: 'ciudades',
        paint: { 'circle-color': '#fff', 'circle-stroke-color': MAPA_COLOR, 'circle-stroke-width': 2,
                 'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 1, 3, 20, 7] } }, 'country-label');
      mapaListo = true;
    }
    const clave = juego + '|' + ano;
    if (!mapaCache[clave]) {
      const tz = -new Date().getTimezoneOffset();
      const r = await pedir('/trips/map?game=' + juego + (ano ? '&year=' + ano + '&tz=' + tz : ''));
      if (pedido !== mapaPedido) return;
      if (!r.ok) { avisoMapa(t('mapFailed')); return; }
      mapaCache[clave] = r.datos;
    }
    avisoMapa('');
    pintarDatosMapa(mapaCache[clave], juego);
  }

  // ---------------------------------------------------- cinta del resumen
  function fechaCorta(iso) {
    if (!iso) return '';
    try {
      // El ano solo si no es este: "Sep 27" y no "Sep 27, 26".
      const f = new Date(iso);
      const opciones = { day: 'numeric', month: 'short' };
      if (f.getFullYear() !== new Date().getFullYear()) opciones.year = 'numeric';
      return f.toLocaleDateString(idioma, opciones);
    } catch (e) { return iso.slice(0, 10); }
  }

  function pintarCinta() {
    pintarAvisoAno();
    const caja = $('quickStats');
    caja.innerHTML = '';
    if (!totales.length && !resumen.length && !recientes.length) { caja.hidden = true; return; }
    // Kilometros y horas se pueden sumar entre juegos; la plata no (dos
    // economias distintas), por eso aca no hay plata: va por juego abajo.
    // La distancia sale de las sesiones, no de los viajes (ver arriba).
    const suma = (lista, campo) => lista.reduce((a, x) => a + (x[campo] || 0), 0);
    const ultimo = recientes[0];
    let lugar = null, cuando = null;
    if (ultimo) {
      const enCurso = ultimo.status === 'in_progress';
      lugar = enCurso ? (ultimo.city_src || ultimo.city_dst) : (ultimo.city_dst || ultimo.city_src);
      const region = enCurso ? (ultimo.region_src || ultimo.region_dst)
                             : (ultimo.region_dst || ultimo.region_src);
      cuando = [nombreDeRegion(region, ultimo.game), (ultimo.game || '').toUpperCase(),
                enCurso ? t('tripOpen') : fechaCorta(ultimo.delivered_at || ultimo.started_at)]
        .filter(Boolean).join(' · ');
    }
    const aTiempo = suma(resumen, 'on_time');
    const sesiones = suma(totales, 'sessions');
    [
      [distancia(suma(totales, 'distance_km')), t('quickDistance'), t('totalsAll')],
      [numero(suma(resumen, 'delivered')), t('quickDeliveries'),
       aTiempo ? t('quickOnTime', numero(aTiempo)) : null],
      [duracion(suma(totales, 'real_hours')) || '0 min', t('quickHours'),
       sesiones ? t('quickSessions', numero(sesiones)) : null],
      [lugar || '-', t('quickLastSeen'), cuando]
    ].forEach(([valor, rotulo, sub]) => {
      const div = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = valor;
      b.title = valor;
      div.appendChild(b);
      const etq = document.createElement('span');
      etq.className = 'etq';
      etq.textContent = rotulo;
      div.appendChild(etq);
      if (sub) {
        const s = document.createElement('span');
        s.className = 'sub';
        s.textContent = sub;
        div.appendChild(s);
      }
      caja.appendChild(div);
    });
    caja.hidden = false;
  }

  // ------------------------------------------------------ tabla de viajes
  // La misma tabla para los ultimos viajes del resumen y para el logbook.
  // Cada una se repinta con su propia funcion, que se pasa para que abrir el
  // detalle o borrar un viaje repinte la tabla en la que se hizo.
  function etiquetaDeEstado(v) {
    if (v.status === 'in_progress') return etiqueta('open', t('tripOpen'));
    if (v.status === 'cancelled') return etiqueta('late', t('tripCancelled'));
    if (v.status === 'abandoned') return etiqueta('gris', t('tripAbandoned'));
    if (v.on_time === true) return etiqueta('ontime', t('tripOnTime'));
    if (v.on_time === false) return etiqueta('late', t('tripLate'));
    return null;
  }

  // Lo que se cobro, o lo que costo. Un viaje cancelado no cobro el pago
  // ofrecido: mostrarlo en la columna se leia como plata ganada (Atenas ->
  // Pristina, 34.790 EUR, cuando cancelar costo 12.000). En curso se muestra
  // lo ofrecido, que es lo que se va a cobrar.
  function celdaPago(fila, v) {
    if (v.status === 'cancelled' || v.status === 'abandoned') {
      const td = celda(fila, v.cancel_penalty ? '\u2212' + plata(v.cancel_penalty, v.currency) : '',
                       'num negativo');
      if (v.cancel_penalty) td.title = t('tripPenalty');
      return td;
    }
    return celda(fila, v.revenue ? plata(v.revenue, v.currency) : '', 'num');
  }

  function celda(fila, texto, clase) {
    const td = document.createElement('td');
    if (clase) td.className = clase;
    if (texto != null) td.textContent = texto;
    fila.appendChild(td);
    return td;
  }

  function distanciaEnTabla(v) {
    // Las tres distancias son distintas a proposito: la del viaje es la del
    // juego. La nuestra solo aparece sola si el juego no dio la suya, y
    // dicha como lo que es.
    if (v.distance_game_km) return distancia(v.distance_game_km);
    if (v.distance_tracked_km) return t('tripTracked', distancia(v.distance_tracked_km));
    return '';
  }

  function tablaViajes(lista, repintar) {
    const tabla = document.createElement('table');
    tabla.className = 'viajes';
    const cabeza = document.createElement('thead');
    const tr = document.createElement('tr');
    // "Vehiculo" y no "camion": en un trabajo con auto ahi va el auto.
    [['colDate', ''], ['colRoute', ''], ['tripVehicle', ''],
     ['colDistance', 'num'], ['colTime', 'num'], ['colPay', 'num']].forEach(([clave, clase]) => {
      const th = document.createElement('th');
      th.textContent = t(clave);
      if (clase) th.className = clase;
      tr.appendChild(th);
    });
    cabeza.appendChild(tr);
    tabla.appendChild(cabeza);

    const cuerpo = document.createElement('tbody');
    lista.forEach((v) => {
      const fila = document.createElement('tr');
      fila.className = 'fila' + (v._abierto ? ' abierta' : '');
      fila.tabIndex = 0;
      fila.setAttribute('aria-expanded', v._abierto ? 'true' : 'false');
      celda(fila, fechaCorta(v.delivered_at || v.started_at), 'cuando');

      const ruta = celda(fila, null, 'ruta-celda');
      const chip = document.createElement('span');
      chip.className = 'juego-chip';
      chip.textContent = (v.game || '').toUpperCase();
      ruta.appendChild(chip);
      // Trabajo con auto (ATS 1.61): lo deduce la API, porque llega sin peso
      // de carga. Se marca para que no parezca un viaje de camion raro.
      // Un bus (Coaches) lo dice el cliente, igual con su chip.
      if (v.job_kind === 'car' || v.job_kind === 'bus') {
        const auto = document.createElement('span');
        auto.className = 'juego-chip auto';
        auto.textContent = t(v.job_kind === 'bus' ? 'jobKindBus' : 'jobKindCar');
        ruta.appendChild(auto);
      }
      // Las ciudades no se parten ("Las / Vegas"): las etiquetas bajan.
      // Sin ciudades (viaje sin terminar), la carga o "Viaje", en gris.
      // El nombre lleva a la pagina del viaje; tocar el resto de la fila lo
      // despliega aca. En un perfil publico, solo si ese viaje se comparte.
      const sePuedeAbrir = !modoPublico || perfilCompleto;
      const conPagina = sePuedeAbrir || v.shared;
      const nombre = document.createElement(conPagina ? 'a' : 'span');
      if (conPagina) {
        nombre.href = linkDeViaje(v.id);
        nombre.addEventListener('click', (e) => e.stopPropagation());
        nombre.addEventListener('keydown', (e) => e.stopPropagation());
      }
      const ciudades = [v.city_src, v.city_dst].filter(Boolean).join(' → ');
      nombre.className = ciudades ? 'ruta-txt' : 'ruta-txt sin-ciudades';
      nombre.textContent = ciudades || v.cargo || t('tripUnnamed');
      ruta.appendChild(nombre);
      // Con un espacio antes de cada etiqueta: sin eso no hay donde partir el
      // renglon, la celda no se achica y la tabla se salia de la tarjeta.
      const estado = etiquetaDeEstado(v);
      if (estado) ruta.append(' ', estado);
      // La economia modeada se muestra y no se esconde: un viaje de 900 000
      // euros con un mod de dinero no es comparable con el resto.
      if (v.modded) ruta.append(' ', etiqueta('gris', t('tripModded')));
      const carga = [v.cargo, masa(v.cargo_mass)].filter(Boolean).join(' · ');
      if (carga) {
        const chico = document.createElement('span');
        chico.className = 'chico-gris';
        chico.textContent = carga;
        ruta.appendChild(chico);
      }

      celda(fila, [v.truck_brand, v.truck_name].filter(Boolean).join(' '), 'oculto-movil camion');
      celda(fila, distanciaEnTabla(v), v.distance_game_km ? 'num' : 'num gris');
      celda(fila, duracion(v.real_hours) || '', 'num');
      celdaPago(fila, v);

      // En el perfil publico no se abre el detalle: el recorrido es por
      // donde pasaste, y un perfil publico no lo da punto a punto. Si lo
      // sigo (aceptado), si: aceptar es dar ese permiso.
      if (sePuedeAbrir) {
        const abrir = () => alternarDetalle(v, repintar);
        fila.addEventListener('click', abrir);
        fila.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
        });
      } else {
        fila.removeAttribute('tabindex');
        fila.removeAttribute('aria-expanded');
      }
      cuerpo.appendChild(fila);

      if (v._abierto) {
        const det = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.className = 'detalle-celda';
        td.appendChild(panelDetalle(v));
        // Lo que el viaje costo aparte del sueldo. Si no se muestra nunca,
        // nadie se entera de que un dia deja de llegar.
        const sinCobrar = v.status === 'cancelled' || v.status === 'abandoned';
        sumar(td, renglon([
          sinCobrar && v.cancel_penalty ? t('tripPenalty') + ' ' + plata(v.cancel_penalty, v.currency) : null,
          sinCobrar && v.revenue ? t('tripOffered') + ' ' + plata(v.revenue, v.currency) : null,
          v.fuel_used ? t('tripFuel') + ' ' + volumen(v.fuel_used) : null,
          v.tolls ? t('tripTolls') + ' ' + plata(v.tolls, v.currency) : null,
          v.fines ? t('tripFines') + ' ' + plata(v.fines, v.currency) : null,
          v.ferries ? t('tripFerries') + ' ' + plata(v.ferries, v.currency) : null,
          v.damage_delta ? t('tripDamage') + ' +' + numero(v.damage_delta, 1) + ' %' : null
        ]));
        const verPagina = document.createElement('a');
        verPagina.className = 'btn chico ver-pagina';
        verPagina.href = linkDeViaje(v.id);
        verPagina.textContent = t('tripPageOpen');
        td.appendChild(verPagina);
        // Recien con el detalle: mientras llega, la tabla se redibuja y un
        // campo de nota a medio escribir se perdia.
        // Corregir, la nota y borrar son del dueno del viaje.
        if (!modoPublico) {
          if (v._detalle) td.appendChild(panelCorreccion(v, repintar));
          const acciones = document.createElement('div');
          acciones.className = 'acciones';
          if (v._detalle) acciones.appendChild(botonCompartir(v));
          acciones.appendChild(botonBorrar(v));
          td.appendChild(acciones);
        }
        det.appendChild(td);
        cuerpo.appendChild(det);
      }
    });
    tabla.appendChild(cuerpo);
    return tabla;
  }

  function panelCorreccion(v, repintar) {
    // Lo que la persona puede corregir: un viaje que quedo en curso (un
    // trabajo cancelado que el cliente no vio) y una nota. Entregado a mano
    // no: eso lo dice el juego, con su distancia y su pago.
    const caja = document.createElement('div');
    caja.className = 'correccion';
    if (v.status === 'in_progress' || v.status === 'abandoned') {
      const botones = document.createElement('div');
      botones.className = 'botones';
      const opciones = v.status === 'in_progress' ? ['cancelled', 'abandoned'] : ['cancelled'];
      opciones.forEach((estado) => {
        const b = document.createElement('button');
        b.className = 'btn chico';
        b.textContent = t(estado === 'cancelled' ? 'tripMarkCancelled' : 'tripMarkUnfinished');
        b.addEventListener('click', () => corregirViaje(v, { status: estado }, repintar, b));
        botones.appendChild(b);
      });
      caja.appendChild(botones);
    }
    // La nota, cerrada hasta que se la pide: un cuadro de texto abierto en
    // cada viaje pesaba mas que el viaje.
    if (!v.note && v._borradorNota == null && !v._notaAbierta) {
      const abrirNota = document.createElement('button');
      abrirNota.className = 'linkish';
      abrirNota.textContent = t('tripNoteAdd');
      abrirNota.addEventListener('click', () => { v._notaAbierta = 'enfocar'; repintar(); });
      caja.appendChild(abrirNota);
      return caja;
    }
    const etiquetaNota = document.createElement('label');
    etiquetaNota.textContent = t('tripNoteLabel');
    const area = document.createElement('textarea');
    area.maxLength = 500;
    area.placeholder = t('tripNotePlaceholder');
    // Lo escrito sobrevive a que la tabla se redibuje (llega otro dato, se
    // abre otro viaje): se guarda en el viaje hasta que se manda.
    area.value = v._borradorNota != null ? v._borradorNota : (v.note || '');
    area.addEventListener('input', () => { v._borradorNota = area.value; });
    if (v._notaAbierta === 'enfocar') {
      v._notaAbierta = true;
      requestAnimationFrame(() => area.focus());
    }
    etiquetaNota.appendChild(area);
    caja.appendChild(etiquetaNota);
    const guardar = document.createElement('button');
    guardar.className = 'btn chico';
    guardar.textContent = t('tripNoteSave');
    guardar.addEventListener('click', () => corregirViaje(v, { note: area.value }, repintar, guardar));
    const fila = document.createElement('div');
    fila.className = 'botones';
    fila.appendChild(guardar);
    caja.appendChild(fila);
    return caja;
  }

  async function corregirViaje(v, cambios, repintar, boton) {
    boton.disabled = true;
    const { ok, datos } = await pedir('/trips/' + v.id, { method: 'PATCH', body: cambios });
    boton.disabled = false;
    if (!ok) { avisar(t(datos.error || 'error'), 'bad'); return; }
    if ('note' in cambios) v._borradorNota = null;
    // El viaje puede estar en las dos tablas: se actualiza en las dos.
    [viajes, recientes].forEach((lista) => lista.forEach((x) => {
      if (x.id === v.id) Object.assign(x, datos.trip);
    }));
    if (v._detalle) Object.assign(v._detalle, datos.trip);
    Object.assign(v, datos.trip);
    repintar();
    avisar(t('savedOk'), 'ok');
    if (VIAJE) return;   // en la pagina del viaje no hay tablas ni resumen
    pintarRecientes();
    // Cambiar el estado mueve los numeros (entregas, paises): se piden de nuevo.
    if (cambios.status) { traerResumen(); traerActivo(); traerLogros(); }
  }

  async function alternarDetalle(v, repintar) {
    v._abierto = !v._abierto;
    repintar();
    if (!v._abierto || v._detalle) return;
    // El recorrido son un par de KB por viaje, asi que se pide solo cuando
    // alguien abre uno, y una sola vez.
    const { ok, datos } = await pedir((modoPublico ? '/follow/trip/' : '/trips/') + v.id);
    if (!ok) { v._abierto = false; repintar(); return; }
    v._detalle = datos.trip;
    repintar();
  }

  function botonBorrar(viaje) {
    // Dos pasos y no un confirm() del navegador: un viaje lleva por donde
    // pasaste y a que hora, asi que poder sacar uno solo es parte de que los
    // datos sean tuyos, pero no con un click distraido.
    const boton = document.createElement('button');
    boton.className = 'btn chico danger';
    boton.textContent = t('tripRemove');
    let armado = false;
    const desarmar = () => {
      armado = false;
      boton.textContent = t('tripRemove');
      boton.classList.remove('armado');
    };
    boton.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!armado) {
        armado = true;
        boton.textContent = t('tripRemoveSure');
        boton.classList.add('armado');
        setTimeout(() => { if (armado) desarmar(); }, 5000);
        return;
      }
      boton.disabled = true;
      const { ok, status, datos } = await pedir('/trips/' + viaje.id, { method: 'DELETE' });
      // Un 404 es que ya no estaba: el resultado que se pidio, no un error.
      if (!ok && status !== 404) {
        boton.disabled = false;
        desarmar();
        avisar(t(datos.error || 'error'), 'bad');
        return;
      }
      if (VIAJE) { location.href = '/account/#logbook'; return; }
      // Puede estar en las dos tablas a la vez: sale de las dos, y el
      // resumen se vuelve a pedir porque contaba a este viaje.
      viajes = viajes.filter((v) => v.id !== viaje.id);
      if (totalLogbook) totalLogbook -= 1;
      pintarViajes();
      traerRecientes();
      traerResumen();
      avisar(t('savedOk'), 'ok');
    });
    return boton;
  }

  // ------------------------------------------------ tarjeta para compartir
  // Imagen de un viaje para Instagram o Discord (auditoria del 12-10, P2):
  // recorrido coloreado por velocidad, ciudades, los numeros del viaje, el
  // usuario y trucksim-dash.com. 1080 x 1350 es el vertical de Instagram y
  // en Discord se ve entera. En el telefono abre el menu de compartir; en la
  // PC se descarga.
  const TARJETA_W = 1080, TARJETA_H = 1350;

  function botonCompartir(v) {
    const boton = document.createElement('button');
    boton.className = 'btn chico';
    boton.textContent = t('tripShare');
    boton.addEventListener('click', async (e) => {
      e.stopPropagation();
      boton.disabled = true;
      try {
        const lienzo = await tarjetaDeViaje(v);
        const blob = await new Promise((ok) => lienzo.toBlob(ok, 'image/png'));
        const nombre = 'truckdash-' + [v.city_src, v.city_dst].filter(Boolean).join('-')
          .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
        const archivo = new File([blob], nombre || 'truckdash-trip.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
          try {
            await navigator.share({ files: [archivo], text: 'trucksim-dash.com' });
          } catch (err) {
            if (!err || err.name !== 'AbortError') descargar(blob, archivo.name);
          }
        } else {
          descargar(blob, archivo.name);
        }
      } catch (err) {
        avisar(t('error'), 'bad');
      } finally {
        boton.disabled = false;
      }
    });
    return boton;
  }

  function descargar(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    avisar(t('tripShareSaved'), 'ok');
  }

  function cargarImagen(src) {
    return new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = src;
    });
  }

  // Escribe `texto` con el tamano mas grande que entra en `ancho` (sin bajar
  // de `minimo`); si ni asi entra, lo corta con puntos suspensivos.
  function textoAjustado(ctx, texto, ancho, tam, minimo, peso, color, x, y) {
    const fuente = (n) => `${peso} ${n}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    let n = tam;
    ctx.font = fuente(n);
    while (n > minimo && ctx.measureText(texto).width > ancho) { n -= 2; ctx.font = fuente(n); }
    let salida = texto;
    if (ctx.measureText(salida).width > ancho) {
      while (salida.length > 1 && ctx.measureText(salida + '…').width > ancho) salida = salida.slice(0, -1);
      salida += '…';
    }
    ctx.fillStyle = color;
    ctx.fillText(salida, x, y);
  }

  function redondeado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function tarjetaDeViaje(v) {
    const d = v._detalle || {};
    const lienzo = document.createElement('canvas');
    lienzo.width = TARJETA_W;
    lienzo.height = TARJETA_H;
    const ctx = lienzo.getContext('2d');
    const fuente = (peso, tam) => `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const M = 60, ANCHO = TARJETA_W - 2 * M;

    // Fondo
    const fondo = ctx.createLinearGradient(0, 0, 0, TARJETA_H);
    fondo.addColorStop(0, '#141922');
    fondo.addColorStop(1, '#0b0d10');
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, TARJETA_W, TARJETA_H);

    // Encabezado: logo, nombre y juego
    const logo = await cargarImagen('/app/assets/logo.svg');
    if (logo) ctx.drawImage(logo, M, 52, 52, 52);
    ctx.font = fuente(700, 38);
    ctx.fillStyle = '#f2f3f5';
    ctx.textBaseline = 'middle';
    ctx.fillText('Truck', M + 66, 79);
    const anchoTruck = ctx.measureText('Truck ').width;
    ctx.fillStyle = '#3b9eff';
    ctx.fillText('Dash', M + 66 + anchoTruck, 79);
    const juego = (v.game || '').toUpperCase();
    if (juego) {
      ctx.font = fuente(700, 28);
      const w = ctx.measureText(juego).width + 32;
      redondeado(ctx, TARJETA_W - M - w, 58, w, 44, 10);
      ctx.fillStyle = v.game === 'ats' ? 'rgba(255,138,61,0.18)' : 'rgba(59,158,255,0.18)';
      ctx.fill();
      ctx.fillStyle = v.game === 'ats' ? '#ff8a3d' : '#3b9eff';
      ctx.textAlign = 'center';
      ctx.fillText(juego, TARJETA_W - M - w / 2, 81);
      ctx.textAlign = 'left';
    }

    // Titulo: de donde a donde, y las empresas
    ctx.textBaseline = 'alphabetic';
    const titulo = [v.city_src, v.city_dst].filter(Boolean).join(' → ') || t('tripShare');
    textoAjustado(ctx, titulo, ANCHO, 68, 36, 800, '#ffffff', M, 196);
    const empresas = [d.company_src, d.company_dst].filter(Boolean).join(' → ');
    if (empresas) textoAjustado(ctx, empresas, ANCHO, 32, 22, 500, '#9aa4b2', M, 244);

    // Mapa del recorrido
    const caja = { x: M, y: 280, w: ANCHO, h: 700 };
    redondeado(ctx, caja.x, caja.y, caja.w, caja.h, 24);
    ctx.fillStyle = '#14171c';
    ctx.fill();
    dibujarEnTarjeta(ctx, caja, cortarSaltos(d.route || []), [v.city_src, v.city_dst]);

    // Numeros del viaje: dos filas de tres
    const sinCobrar = v.status === 'cancelled' || v.status === 'abandoned';
    const estado = etiquetaDeEstado(v);
    const datos = [
      [t('colDistance'), distanciaEnTabla(v) || '-'],
      [t('tripCargo'), v.cargo || '-'],
      [t(etiquetaDeVehiculo(v)), [v.truck_brand, v.truck_name].filter(Boolean).join(' ') || '-'],
      [t('colTime'), v.real_hours ? duracion(v.real_hours) : '-'],
      [t('colPay'), sinCobrar || v.modded || !v.revenue ? '-' : plata(v.revenue, v.currency)],
      [t('tripStatus'), estado ? estado.textContent.charAt(0).toUpperCase() + estado.textContent.slice(1) : '-'],
    ];
    const colW = ANCHO / 3;
    datos.forEach(([etq, valor], i) => {
      const x = M + (i % 3) * colW, y = 1050 + Math.floor(i / 3) * 120;
      ctx.font = fuente(600, 24);
      ctx.fillStyle = '#9aa4b2';
      ctx.fillText(String(etq).toUpperCase(), x, y);
      const color = i === 5 && v.on_time === true ? '#4caf50' : i === 5 && (v.on_time === false || sinCobrar) ? '#ff8a3d' : '#f2f3f5';
      textoAjustado(ctx, String(valor), colW - 24, 40, 24, 700, color, x, y + 48);
    });

    // Pie: usuario y fecha, y la direccion
    ctx.font = fuente(500, 28);
    ctx.fillStyle = '#9aa4b2';
    const cuando = v.delivered_at || v.started_at;
    // En la pagina de un viaje, quien lo manejo: puede no ser quien la mira.
    const deQuien = v._duenio || usuario;
    const pie = [deQuien && deQuien.username ? '@' + deQuien.username : null, cuando ? fecha(cuando) : null]
      .filter(Boolean).join(' · ');
    ctx.fillText(pie, M, TARJETA_H - 60);
    ctx.font = fuente(700, 30);
    ctx.fillStyle = '#3b9eff';
    ctx.textAlign = 'right';
    ctx.fillText('trucksim-dash.com', TARJETA_W - M, TARJETA_H - 60);
    ctx.textAlign = 'left';
    return lienzo;
  }

  // El mismo dibujo que el detalle (dibujarRecorrido), en el canvas: norte
  // arriba, la forma del recorrido entera adentro de la caja, tramos del
  // color de su velocidad, huecos punteados y las ciudades en las puntas.
  function dibujarEnTarjeta(ctx, caja, segmentos, nombres) {
    const puntos = [];
    segmentos.forEach((seg) => seg.forEach((p) => puntos.push(p)));
    if (puntos.length < 2) {
      ctx.font = '500 30px system-ui, sans-serif';
      ctx.fillStyle = '#5c6470';
      ctx.textAlign = 'center';
      ctx.fillText(t('tripNoRoute'), caja.x + caja.w / 2, caja.y + caja.h / 2);
      ctx.textAlign = 'left';
      return;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    puntos.forEach((p) => {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    });
    const aire = 90;
    const escala = Math.min((caja.w - 2 * aire) / ((maxX - minX) || 1), (caja.h - 2 * aire) / ((maxY - minY) || 1));
    const ox = caja.x + caja.w / 2 - ((minX + maxX) / 2) * escala;
    const oy = caja.y + caja.h / 2 - ((minY + maxY) / 2) * escala;
    const X = (p) => ox + p[0] * escala, Y = (p) => oy + p[1] * escala;
    const tope = topeDeVelocidad(segmentos);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    segmentos.forEach((seg, i) => {
      const previo = segmentos[i - 1];
      if (previo && previo.length && seg.length) {
        ctx.setLineDash([14, 14]);
        ctx.strokeStyle = 'rgba(154,164,178,0.6)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(X(previo[previo.length - 1]), Y(previo[previo.length - 1]));
        ctx.lineTo(X(seg[0]), Y(seg[0]));
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (seg.length < 2) return;
      ctx.lineWidth = 10;
      if (tope && seg.every((p) => p.length > 2)) {
        for (let k = 1; k < seg.length; k++) {
          ctx.strokeStyle = colorDeVelocidad((seg[k - 1][2] + seg[k][2]) / 2, tope);
          ctx.beginPath();
          ctx.moveTo(X(seg[k - 1]), Y(seg[k - 1]));
          ctx.lineTo(X(seg[k]), Y(seg[k]));
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = '#3b9eff';
        ctx.beginPath();
        seg.forEach((p, k) => (k ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
        ctx.stroke();
      }
    });
    const puntas = [puntos[0], puntos[puntos.length - 1]];
    puntas.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(X(p), Y(p), 14, 0, Math.PI * 2);
      ctx.fillStyle = i ? '#ff8a3d' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#0b0d10';
      ctx.stroke();
    });
    // Los nombres al lado de cada punta, hacia adentro de la caja
    nombres.forEach((nombre, i) => {
      if (!nombre || (i === 1 && nombre === nombres[0])) return;
      const p = puntas[i];
      ctx.font = '700 30px system-ui, sans-serif';
      const w = ctx.measureText(nombre).width;
      let x = X(p) + 26, y = Y(p) + 10;
      if (x + w > caja.x + caja.w - 20) x = X(p) - 26 - w;
      if (i === 1 && Math.abs(Y(puntas[0]) - Y(p)) < 50 && Math.abs(X(puntas[0]) - X(p)) < 300) y += 44;
      ctx.fillStyle = 'rgba(11,13,16,0.75)';
      redondeado(ctx, x - 10, y - 32, w + 20, 44, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(nombre, x, y);
    });
  }

  // ----------------------------------------------------- pagina de un viaje
  // Cada viaje tiene su direccion, /trip/?ID, con todo lo que se sabe de el
  // en una grilla: el mapa del juego con el recorrido, la velocidad a lo
  // largo, los tiempos, la plata y el camion. Quien la puede ver lo decide la
  // API (/trip-page/{id}): el dueno, a quien acepto como seguidor, y
  // cualquiera con el link si el dueno prendio compartir ese viaje. En un
  // viaje en curso es la pagina de estado: se actualiza sola.
  const VIAJE_CADA_MS = 60000;   // el cliente manda un checkpoint cada 2 min
  let viajeMapa = null;          // { mapa, cargado }
  let viajePagina = null;        // lo ultimo que contesto la API
  let viajeReloj = null;

  function linkDeViaje(id) {
    const api = API === API_POR_DEFECTO ? '' : '&api=' + encodeURIComponent(API);
    return '/trip/?' + encodeURIComponent(id) + api;
  }

  function hacer(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  async function cargarViaje() {
    document.documentElement.classList.add('viaje');
    // La direccion que se copia de la barra es la corta. Misma profundidad
    // que /account/, asi que los archivos relativos siguen andando.
    try { history.replaceState(null, '', linkDeViaje(VIAJE)); } catch (e) {}
    let r;
    try { r = await pedir('/trip-page/' + encodeURIComponent(VIAJE)); } catch (e) { r = { ok: false, status: 0 }; }
    if (!r.ok) {
      const falta = r.status === 404;
      $('tripMissing').setAttribute('data-i18n', falta ? 'tripPageNotFound' : 'offline');
      $('tripMissing').textContent = t(falta ? 'tripPageNotFound' : 'offline');
      $('tripMissingBox').hidden = false;
      $('tripSignIn').hidden = !falta;
      mostrarVista('viewTrip');
      return;
    }
    viajePagina = r.datos;
    mostrarVista('viewTrip');
    pintarViaje();
    if (viajePagina.trip.status === 'in_progress') {
      viajeReloj = setInterval(refrescarViaje, VIAJE_CADA_MS);
      document.addEventListener('visibilitychange', refrescarViaje);
    }
  }

  async function refrescarViaje() {
    if (document.hidden || !viajePagina) return;
    let r;
    try { r = await pedir('/trip-page/' + encodeURIComponent(VIAJE)); } catch (e) { return; }
    if (!r.ok) {
      // Dejo de compartirse, o se borro. Un corte de red, en cambio, no saca
      // lo que ya se esta viendo.
      if (r.status === 404) location.reload();
      return;
    }
    // Lo que se estaba escribiendo en la nota no se pierde: vive en el viaje.
    const { _borradorNota, _notaAbierta } = viajePagina.trip;
    viajePagina = r.datos;
    Object.assign(viajePagina.trip, { _borradorNota, _notaAbierta });
    if (viajePagina.trip.status !== 'in_progress') {
      clearInterval(viajeReloj);
      document.removeEventListener('visibilitychange', refrescarViaje);
    }
    const escribiendo = document.activeElement && document.activeElement.tagName === 'TEXTAREA';
    if (!escribiendo) pintarViaje();
  }

  // Tarjeta de la grilla: titulo y pares rotulo/valor. Sin ningun valor no
  // hay tarjeta: un viaje viejo o cortado no muestra una pila de guiones.
  function tarjetaDatos(clave, filas, extra) {
    const con = filas.filter(([, valor]) => valor != null && valor !== '');
    if (!con.length && !extra) return null;
    const caja = hacer('section', 'card');
    caja.appendChild(hacer('h2', null, t(clave)));
    if (con.length) {
      const dl = hacer('dl', 'datos');
      con.forEach(([rotulo, valor, clase]) => {
        const fila = hacer('div', clase);
        fila.appendChild(hacer('dt', null, t(rotulo)));
        fila.appendChild(hacer('dd', null, valor));
        dl.appendChild(fila);
      });
      caja.appendChild(dl);
    }
    sumar(caja, extra);
    return caja;
  }

  function pintarViaje() {
    if (!viajePagina) return;
    const { trip: v, user: quien, access } = viajePagina;
    const mio = access === 'owner';
    v._detalle = v;       // la tarjeta para compartir lee el recorrido de ahi
    v._duenio = quien;
    const nombre = [v.city_src, v.city_dst].filter(Boolean).join(' → ') || v.cargo || t('tripUnnamed');
    document.title = nombre + ' — Truck Dash';
    $('tripBack').hidden = !mio;
    $('tripName').textContent = nombre;

    const chips = $('tripChips');
    chips.textContent = '';
    chips.append(hacer('span', 'juego-chip', (v.game || '').toUpperCase()));
    if (v.job_kind === 'car' || v.job_kind === 'bus') {
      chips.append(hacer('span', 'juego-chip auto', t(v.job_kind === 'bus' ? 'jobKindBus' : 'jobKindCar')));
    }
    // En curso no es lo mismo que manejando: lo dice la API (hubo noticias en
    // los ultimos minutos).
    const estado = v.status === 'in_progress' && !viajePagina.driving
      ? etiqueta('gris', t('filterInProgress')) : etiquetaDeEstado(v);
    if (v.status === 'delivered') chips.append(etiqueta('ontime', t('statsDelivered')));
    if (estado) chips.append(estado);
    if (v.modded) chips.append(etiqueta('gris', t('tripModded')));

    const autor = $('tripDriver');
    autor.textContent = '';
    if (quien) autor.append(avatarDe(quien), linkAPerfil(quien));
    autor.append(hacer('span', 'muted small', fechaHora(v.delivered_at || v.started_at)));

    pintarAccionesViaje(v, mio);
    pintarAvanceViaje(v);
    pintarMapaViaje(v);
    pintarGrillaViaje(v, mio);
  }

  function pintarAccionesViaje(v, mio) {
    const acciones = $('tripActions');
    acciones.textContent = '';
    if (mio || viajePagina.access === 'link') {
      const copiar = hacer('button', 'btn chico', t('tripPageCopy'));
      copiar.disabled = mio && !v.shared;
      copiar.addEventListener('click', async () => {
        const link = location.origin + linkDeViaje(v.id);
        try { await navigator.clipboard.writeText(link); avisar(t('linkCopied'), 'ok'); } catch (e) { avisar(link, 'ok'); }
      });
      acciones.append(copiar);
    }
    const imagen = botonCompartir(v);
    imagen.textContent = t('tripPageImage');
    acciones.append(imagen);
    $('tripShareCard').hidden = !mio;
    $('tripShared').checked = !!v.shared;
  }

  async function cambiarCompartido() {
    const casilla = $('tripShared');
    casilla.disabled = true;
    let r;
    try {
      r = await pedir('/trips/' + viajePagina.trip.id, { method: 'PATCH', body: { shared: casilla.checked } });
    } catch (e) { r = { ok: false, datos: {} }; }
    casilla.disabled = false;
    if (!r.ok) {
      casilla.checked = !casilla.checked;  // no se guardo
      avisar(t(r.datos.error || 'error'), 'bad');
      return;
    }
    viajePagina.trip.shared = r.datos.trip.shared;
    pintarAccionesViaje(viajePagina.trip, true);
    avisar(t('savedOk'), 'ok');
  }

  // En curso: si esta manejando, cuanto lleva y cuando se supo.
  function pintarAvanceViaje(v) {
    const caja = $('tripLive');
    caja.hidden = v.status !== 'in_progress';
    caja.textContent = '';
    if (caja.hidden) return;
    caja.append(hacer('h2', null, t(viajePagina.driving ? 'drivingNow' : 'filterInProgress')));
    const hecho = v.distance_tracked_km || 0, total = v.distance_planned_km || 0;
    if (total) {
      const barra = hacer('div', 'barrita');
      const lleno = hacer('i');
      lleno.style.width = Math.min(100, hecho / total * 100).toFixed(1) + '%';
      barra.append(lleno);
      caja.append(barra);
    }
    sumar(caja, renglon([total ? t('drivingProgress', distancia(hecho), distancia(total)) : null,
                         t('drivingStarted', hace(v.started_at)), t('tripPageUpdated', hace(viajePagina.last_seen))]));
  }

  function pintarGrillaViaje(v, mio) {
    const grilla = $('tripGrid');
    grilla.textContent = '';
    const poner = (nodo, ancha) => {
      if (!nodo) return;
      if (ancha) nodo.classList.add('ancha');
      grilla.append(nodo);
    };
    const cobrado = v.status === 'delivered';
    const pago = (monto) => (monto ? plata(monto, v.currency) : null);
    const gasto = (monto) => (monto ? '−' + plata(monto, v.currency) : null);
    const lugar = (ciudad, empresa) => [ciudad, empresa].filter(Boolean).join(' · ');

    poner(graficoVelocidad(v), true);
    poner(tarjetaDatos('tripPageJob', [
      ['tripPageFrom', lugar(v.city_src, v.company_src)],
      ['tripPageTo', lugar(v.city_dst, v.company_dst)],
      ['tripCargo', v.cargo],
      ['tripPageWeight', v.cargo_mass ? masa(v.cargo_mass) : null],
      [etiquetaDeVehiculo(v), [v.truck_brand, v.truck_name].filter(Boolean).join(' ')],
    ]));
    poner(tarjetaDatos('colDistance', [
      ['tripPlanned', v.distance_planned_km ? distancia(v.distance_planned_km) : null],
      ['tripGameDistance', v.distance_game_km ? distancia(v.distance_game_km) : null],
      ['tripPageTracked', v.distance_tracked_km ? distancia(v.distance_tracked_km) : null],
      ['tripAvgSpeed', v.avg_speed ? velocidad(v.avg_speed) : null],
      ['statsTopSpeed', v.max_speed ? velocidad(v.max_speed) : null],
    ], v.trimmed ? renglon([t('tripTrimmed')]) : null));
    poner(tarjetaDatos('tripPageTimes', [
      ['tripPageStarted', fechaHora(v.started_at)],
      ['statsDelivered', v.delivered_at && cobrado ? fechaHora(v.delivered_at) : null],
      ['colTime', v.real_hours ? duracion(v.real_hours) : null],
      ['tripPageWheel', v.game_hours ? duracion(v.game_hours) : null],
      ['tripPageAsleep', v.sleep_hours ? duracion(v.sleep_hours) : null],
      ['tripPageTotal', v.total_game_hours ? (v.total_game_hours_approx ? '≈ ' : '') + duracion(v.total_game_hours) : null],
    ]));
    // La plata: lo cobrado menos lo que costo. Sin entregar no hay neto: el
    // pago es lo ofrecido y todavia no es de nadie.
    const costos = (v.tolls || 0) + (v.fines || 0) + (v.ferries || 0);
    poner(tarjetaDatos('tripPageMoney', [
      [cobrado ? 'colPay' : 'tripOffered', pago(v.revenue)],
      ['tripTolls', gasto(v.tolls)],
      ['tripFerries', gasto(v.ferries)],
      ['tripFines', gasto(v.fines)],
      ['tripPenalty', gasto(v.cancel_penalty)],
      ['statsNet', cobrado && v.revenue && costos ? plata(v.revenue - costos, v.currency) : null, 'neto'],
    ]));
    // El consumo con los km que se midieron: el combustible es el de esos.
    const km = v.distance_tracked_km;
    poner(tarjetaDatos(etiquetaDeVehiculo(v), [
      ['tripFuel', v.fuel_used ? volumen(v.fuel_used) : null],
      ['tripPageConsumption', v.fuel_used && km >= 10 ? consumo(v.fuel_used / km * 100) : null],
      ['tripDamage', v.damage_delta != null ? '+' + numero(v.damage_delta, 1) + ' %' : null],
    ]));
    if ((v.countries || []).length) {
      poner(tarjetaDatos('statsCountries', [], listaDePaises(v.countries)));
    }
    const paradas = listaDeParadas(v.bus_stops);
    if (paradas) {
      const caja = hacer('section', 'card');
      caja.append(paradas);
      poner(caja, true);
    }
    const avisos = [];
    if (v.status === 'abandoned') avisos.push(t('tripAbandonedHelp'));
    if (v.vtc && cobrado) {
      avisos.push(t(v.vtc_counts ? 'tripVtc' : 'tripVtcNo'));
      if (v.vtc_review_reason) avisos.push(t('tripVtcReason', v.vtc_review_reason));
    }
    avisos.forEach((texto) => poner(hacer('p', 'notice', texto), true));
    if (mio) {
      const caja = hacer('section', 'card');
      caja.append(panelCorreccion(v, pintarViaje));
      const borrar = hacer('div', 'acciones');
      borrar.append(botonBorrar(v));
      caja.append(borrar);
      poner(caja, true);
    }
    poner(hacer('p', 'muted small trip-id', t('tripPageId') + ' ' + v.id), true);
  }

  // El mapa del juego con el recorrido encima, del color de la velocidad. Sin
  // WebGL, sin los archivos del mapa, en un mapa aparte (Grand Utopia) o si el
  // viaje no entra en la pantalla con el zoom mas lejano que tienen los tiles
  // (de punta a punta de Europa en un celular), el dibujo de siempre.
  async function pintarMapaViaje(v) {
    const segmentos = cortarSaltos(v.route || []);
    const caja = $('tripMap');
    const pie = $('tripMapFoot');
    pie.textContent = '';
    $('tripMapCard').hidden = false;
    if (segmentos.reduce((n, s) => n + s.length, 0) < 2) {
      caja.hidden = true;
      sumar(pie, renglon([t('tripNoRoute')]));
      return;
    }
    const tope = topeDeVelocidad(segmentos);
    if (tope) pie.append(leyendaDeVelocidad(tope));
    if (segmentos.length > 1) sumar(pie, renglon([t('tripRouteGaps')]));
    const mods = (v.map_variant || '').split('+');
    const aparte = mods.includes('grand_utopia') && !mods.includes('eu_grand_utopia');
    try {
      if (aparte || !hayWebgl()) throw new Error('sin mapa');
      if (!viajeMapa) {
        // En la variable antes de esperar: dos repintados seguidos no arman
        // dos mapas.
        viajeMapa = crearMapaViaje(v.game);
        viajeMapa.catch(() => {});
      }
      const mapa = await viajeMapa;
      if (viajePagina.trip !== v) return;  // llego otro estado mientras cargaba
      dibujarEnMapa(mapa, v, segmentos, tope);
    } catch (e) {
      if (viajePagina.trip !== v) return;
      const dibujo = dibujarRecorrido(v.route);
      caja.textContent = '';
      caja.className = 'detalle trip-mapa trip-dibujo';
      if (dibujo) caja.append(conNombres(dibujo, [v.city_src, v.status === 'delivered' ? v.city_dst : null]));
    }
  }

  async function crearMapaViaje(juego) {
    await cargarLibsMapa();
    // La proyeccion de la pagina de las VTC: la misma cuenta que la app.
    if (typeof VtcMapa === 'undefined') await cargarScript('../vtc/mapa.js');
    const mapa = new maplibregl.Map(opcionesMapa('tripMap', juego));
    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    await new Promise((ok) => mapa.once('load', ok));
    const vacio = { type: 'FeatureCollection', features: [] };
    ['tramos', 'huecos', 'puntas', 'aqui'].forEach((id) => mapa.addSource(id, { type: 'geojson', data: vacio }));
    const ancho = ['interpolate', ['linear'], ['zoom'], 4, 3, 10, 6];
    const redondo = { 'line-cap': 'round', 'line-join': 'round' };
    mapa.addLayer({ id: 'huecos', type: 'line', source: 'huecos',
      paint: { 'line-color': '#9aa4b2', 'line-width': 2, 'line-dasharray': [2, 2] } }, 'country-label');
    mapa.addLayer({ id: 'tramos', type: 'line', source: 'tramos', layout: redondo,
      paint: { 'line-color': ['get', 'c'], 'line-width': ancho } }, 'country-label');
    mapa.addLayer({ id: 'puntas', type: 'circle', source: 'puntas',
      paint: { 'circle-color': ['get', 'c'], 'circle-radius': 6, 'circle-stroke-color': '#0b0d10', 'circle-stroke-width': 2 } });
    mapa.addLayer({ id: 'aqui', type: 'circle', source: 'aqui',
      paint: { 'circle-color': '#ffffff', 'circle-radius': 7, 'circle-stroke-color': '#3b9eff', 'circle-stroke-width': 3 } });
    return mapa;
  }

  function dibujarEnMapa(mapa, v, segmentos, tope) {
    const lineas = segmentos.map((seg) => seg.map((p) => VtcMapa.aLngLat(v.game, p[0], p[1])));
    const tramo = (coordinates, c) => ({ type: 'Feature', properties: { c }, geometry: { type: 'LineString', coordinates } });
    const punto = (coordinates, c) => ({ type: 'Feature', properties: { c }, geometry: { type: 'Point', coordinates } });
    const capa = (features) => ({ type: 'FeatureCollection', features });
    const tramos = [], huecos = [];
    segmentos.forEach((seg, i) => {
      const linea = lineas[i];
      if (tope && seg.every((p) => p.length > 2)) {
        for (let k = 1; k < seg.length; k++) {
          tramos.push(tramo([linea[k - 1], linea[k]], colorDeVelocidad((seg[k - 1][2] + seg[k][2]) / 2, tope)));
        }
      } else if (linea.length > 1) tramos.push(tramo(linea, '#3b9eff'));
      if (i) huecos.push(tramo([lineas[i - 1][lineas[i - 1].length - 1], linea[0]], '#9aa4b2'));
    });
    const puntos = lineas.flat();
    mapa.getSource('tramos').setData(capa(tramos));
    mapa.getSource('huecos').setData(capa(huecos));
    mapa.getSource('puntas').setData(capa([punto(puntos[0], '#ffffff'), punto(puntos[puntos.length - 1], '#ff8a3d')]));
    // Se encuadra una vez: despues, el mapa es de quien lo mira.
    if (mapa._encuadrado) return;
    const caja = puntos.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])],
      [Infinity, Infinity, -Infinity, -Infinity]);
    const limites = [[caja[0], caja[1]], [caja[2], caja[3]]];
    // cameraForBounds no baja del zoom minimo: se saca un momento para saber
    // cual haria falta.
    const minimo = mapa.getMinZoom();
    const margen = mapa.getContainer().clientWidth < 500 ? 14 : 50;
    mapa.setMinZoom(0);
    const camara = mapa.cameraForBounds(limites, { padding: margen, maxZoom: 10 });
    mapa.setMinZoom(minimo);
    if (camara && camara.zoom < minimo) {
      mapa.remove();
      viajeMapa = Promise.reject(new Error('no entra'));
      viajeMapa.catch(() => {});
      throw new Error('no entra');
    }
    mapa._encuadrado = true;
    mapa.fitBounds(limites, { padding: margen, maxZoom: 10, duration: 0 });
  }

  // El punto del grafico, tambien en el mapa.
  function marcarEnMapa(v, p) {
    if (!viajeMapa) return;
    viajeMapa.then((mapa) => {
      mapa.getSource('aqui').setData({ type: 'FeatureCollection', features: p ? [{ type: 'Feature', properties: {},
        geometry: { type: 'Point', coordinates: VtcMapa.aLngLat(v.game, p[0], p[1]) } }] : [] });
    }).catch(() => {});
  }

  // La velocidad a lo largo del recorrido. Los puntos no traen hora, asi que
  // el eje es la distancia; el mapa del juego esta a escala y no igual en
  // ciudad que en ruta, por eso los km del cartel son aproximados.
  function graficoVelocidad(v) {
    const puntos = [];
    let largo = 0;
    cortarSaltos(v.route || []).forEach((seg) => seg.forEach((p, k) => {
      if (k) largo += Math.hypot(p[0] - seg[k - 1][0], p[1] - seg[k - 1][1]);
      if (p.length > 2) puntos.push({ d: largo, v: p[2], p, corte: k === 0 });
    }));
    if (puntos.length < 3 || !largo) return null;
    const W = 1000, H = 200;
    const enUnidad = (kmh) => (imperial() ? kmh * 0.621371 : kmh);
    const maximo = Math.max(...puntos.map((x) => enUnidad(x.v)));
    const paso = maximo > 100 ? 50 : 25;
    const techo = Math.max(paso, Math.ceil(maximo / paso) * paso);
    const X = (x) => x.d / largo * W, Y = (x) => H - enUnidad(x.v) / techo * H;

    const caja = hacer('section', 'card');
    caja.append(hacer('h2', null, t('tripPageSpeedChart')));
    const lienzo = hacer('div', 'vel-grafico');
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', [t('tripPageSpeedChart'),
      v.avg_speed ? t('tripAvgSpeed') + ' ' + velocidad(v.avg_speed) : null,
      v.max_speed ? t('statsTopSpeed') + ' ' + velocidad(v.max_speed) : null].filter(Boolean).join(', '));
    for (let y = 0; y <= techo; y += paso) {
      const guia = document.createElementNS(SVG_NS, 'line');
      guia.setAttribute('class', 'guia');
      guia.setAttribute('x1', 0); guia.setAttribute('x2', W);
      guia.setAttribute('y1', H - y / techo * H); guia.setAttribute('y2', H - y / techo * H);
      guia.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(guia);
      const rotulo = hacer('span', 'eje', numero(y));
      rotulo.style.top = (100 - y / techo * 100) + '%';
      lienzo.append(rotulo);
    }
    const traza = document.createElementNS(SVG_NS, 'path');
    traza.setAttribute('class', 'vel');
    traza.setAttribute('vector-effect', 'non-scaling-stroke');
    traza.setAttribute('d', puntos.map((x) => (x.corte ? 'M' : 'L') + X(x).toFixed(1) + ' ' + Y(x).toFixed(1)).join(''));
    svg.append(traza);
    const cursor = hacer('i', 'cursor');
    const cartel = hacer('div', 'cartel');
    cursor.hidden = cartel.hidden = true;
    lienzo.append(svg, cursor, cartel);
    const kmTotal = v.distance_tracked_km || 0;
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const d = (e.clientX - r.left) / r.width * largo;
      const cerca = puntos.reduce((a, b) => (Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a));
      const f = cerca.d / largo;
      cursor.hidden = cartel.hidden = false;
      cursor.style.left = cartel.style.left = (f * 100) + '%';
      cartel.classList.toggle('izq', f > 0.6);
      cartel.textContent = velocidad(cerca.v) + (kmTotal ? ' · ≈ ' + distancia(kmTotal * f) : '');
      marcarEnMapa(v, cerca.p);
    });
    svg.addEventListener('pointerleave', () => {
      cursor.hidden = cartel.hidden = true;
      marcarEnMapa(v, null);
    });
    caja.append(lienzo);
    const puntas = hacer('div', 'vel-puntas muted small');
    puntas.append(hacer('span', null, v.city_src || ''), hacer('span', null, imperial() ? 'mph' : 'km/h'),
                  hacer('span', null, (v.status === 'delivered' && v.city_dst) || ''));
    caja.append(puntas);
    return caja;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // ------------------------------------------------------ ultimos viajes
  const RECIENTES = 5;
  let recientes = [];

  // Primeros pasos: cuenta creada, PC vinculada (ya llegaron datos de manejo)
  // y primer viaje. Se va sola cuando estan los tres. Lo que importa en una
  // cuenta nueva es vincular la PC, y esa tarjeta vivia en Ajustes, donde
  // nadie la buscaba (auditoria del 12-10).
  let recientesListos = false;
  function pintarPrimerosPasos() {
    const caja = $('cardStart');
    if (modoPublico || !recientesListos) { caja.hidden = true; return; }
    const vinculada = totales.length > 0 || recientes.length > 0;
    const viaje = recientes.length > 0;
    caja.hidden = vinculada && viaje;
    if (caja.hidden) return;
    const lista = $('startSteps');
    lista.innerHTML = '';
    const paso = (hecho, titulo, texto, extra) => {
      const li = document.createElement('li');
      if (hecho) li.className = 'hecho';
      const h = document.createElement('strong');
      h.textContent = titulo;
      li.appendChild(h);
      if (!hecho && texto) {
        const p = document.createElement('p');
        p.className = 'muted small';
        p.textContent = texto;
        li.appendChild(p);
      }
      if (!hecho && extra) li.appendChild(extra);
      lista.appendChild(li);
    };
    paso(true, t('startStep1'));
    const ir = document.createElement('a');
    ir.className = 'btn chico primary';
    ir.href = '#settings';
    ir.textContent = t('startStep2Btn');
    ir.addEventListener('click', () => setTimeout(() => { const e = $('deviceInput'); if (e) e.focus(); }, 80));
    paso(vinculada, t('startStep2'), t('startStep2Hint'), ir);
    paso(viaje, t('startStep3'), t('startStep3Hint'));
  }

  function pintarRecientes() {
    pintarPrimerosPasos();
    const lista = $('recentList');
    lista.innerHTML = '';
    const vacio = $('recentEmpty');
    vacio.hidden = recientes.length > 0;
    vacio.textContent = t(totales.length ? 'tripsEmptyDriven' : 'tripsEmpty');
    if (recientes.length) lista.appendChild(tablaViajes(recientes, pintarRecientes));
  }

  async function traerRecientes() {
    const { ok, datos } = await pedir('/trips?limite=' + RECIENTES);
    if (!ok) return;   // sin viajes la pantalla sigue siendo util
    recientes = datos.trips || [];
    recientesListos = true;
    pintarRecientes();
    pintarCinta();
    $('cardRecent').hidden = false;
  }

  // ------------------------------------------------------------ actividad
  // La API la da por dia (en la hora de quien mira); aca se agrupa por
  // semana o mes para el grafico, y se dibuja tal cual en el calendario.
  // Distancia y horas son de las sesiones (todo lo manejado), entregas de los
  // viajes: los dos juegos se suman, porque km y horas si se pueden sumar.
  let actividad = [];
  const PERIODOS_GRAFICO = 12;
  const DIA_MS = 86400000;

  function fechaUTC(iso) {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d));
  }
  function isoDe(fecha) { return fecha.toISOString().slice(0, 10); }
  function lunesDe(fecha) {
    // Semana de lunes a domingo, como en casi todo el mundo que juega ETS2.
    const dia = (fecha.getUTCDay() + 6) % 7;
    return new Date(fecha.getTime() - dia * DIA_MS);
  }
  function hoyLocal() {
    const ahora = new Date();
    return new Date(Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()));
  }

  function porDia() {
    const dias = new Map();
    actividad.forEach((d) => {
      const x = dias.get(d.date) || { distance_km: 0, real_hours: 0, trips: 0 };
      x.distance_km += d.distance_km || 0;
      x.real_hours += d.real_hours || 0;
      x.trips += d.trips || 0;
      dias.set(d.date, x);
    });
    return dias;
  }

  function valorEnTexto(metrica, valor) {
    if (metrica === 'distance_km') return distancia(valor);
    if (metrica === 'real_hours') return duracion(valor) || '0 min';
    return numero(valor);
  }

  function pintarGrafico(dias) {
    const caja = $('activityChart');
    caja.innerHTML = '';
    const metrica = $('activityMetric').value;
    const mensual = $('activityPeriod').value === 'month';
    // Las ultimas 12 semanas o 12 meses, con los vacios en cero: un hueco
    // en el grafico tambien dice algo.
    const hoy = hoyLocal();
    const periodos = [];
    for (let i = PERIODOS_GRAFICO - 1; i >= 0; i--) {
      let inicio;
      if (mensual) inicio = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - i, 1));
      else inicio = new Date(lunesDe(hoy).getTime() - i * 7 * DIA_MS);
      periodos.push({ inicio, valor: 0 });
    }
    const clave = (f) => (mensual ? isoDe(f).slice(0, 7) : isoDe(lunesDe(f)));
    const indice = new Map(periodos.map((p, i) => [clave(p.inicio), i]));
    dias.forEach((x, iso) => {
      const i = indice.get(clave(fechaUTC(iso)));
      if (i !== undefined) periodos[i].valor += x[metrica];
    });

    const maximo = Math.max(...periodos.map((p) => p.valor));
    // Al ancho real de la tarjeta y no escalado: escalado, en un celular la
    // letra de las fechas quedaba de 6 px.
    const ancho = Math.max(300, Math.round(caja.clientWidth || 600));
    const alto = 170, base = 140, arriba = 18;
    const angosto = ancho < 480;
    const paso = ancho / periodos.length;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + ancho + ' ' + alto);
    svg.setAttribute('role', 'img');
    const etiquetaFecha = (f) => (mensual
      ? f.toLocaleDateString(idioma, { month: 'short', timeZone: 'UTC' })
      : f.toLocaleDateString(idioma, { day: 'numeric', month: 'short', timeZone: 'UTC' }));
    svg.setAttribute('aria-label', periodos.map((p) =>
      etiquetaFecha(p.inicio) + ': ' + valorEnTexto(metrica, p.valor)).join(', '));
    periodos.forEach((p, i) => {
      const h = maximo ? (p.valor / maximo) * (base - arriba) : 0;
      const x = i * paso + paso * 0.18;
      const barra = document.createElementNS(SVG_NS, 'rect');
      barra.setAttribute('class', 'barra' + (p.valor ? '' : ' vacia'));
      barra.setAttribute('x', x);
      barra.setAttribute('width', paso * 0.64);
      // Un periodo sin nada igual se ve, como una raya en el piso.
      barra.setAttribute('y', base - Math.max(h, 1.5));
      barra.setAttribute('height', Math.max(h, 1.5));
      barra.setAttribute('rx', 2);
      const titulo = document.createElementNS(SVG_NS, 'title');
      titulo.textContent = etiquetaFecha(p.inicio) + ': ' + valorEnTexto(metrica, p.valor);
      barra.appendChild(titulo);
      svg.appendChild(barra);
      if (p.valor && p.valor === maximo) {
        const tope = document.createElementNS(SVG_NS, 'text');
        tope.setAttribute('class', 'tope');
        tope.setAttribute('x', x + paso * 0.32);
        tope.setAttribute('y', base - h - 5);
        tope.setAttribute('text-anchor', 'middle');
        tope.textContent = valorEnTexto(metrica, p.valor);
        svg.appendChild(tope);
      }
      // Una etiqueta si y una no en semanal: doce fechas no entran en un
      // celular sin pisarse.
      if ((mensual && !angosto) || i % 2 === (periodos.length - 1) % 2) {
        const txt = document.createElementNS(SVG_NS, 'text');
        txt.setAttribute('x', x + paso * 0.32);
        txt.setAttribute('y', alto - 8);
        txt.setAttribute('text-anchor', 'middle');
        txt.textContent = etiquetaFecha(p.inicio);
        svg.appendChild(txt);
      }
    });
    const piso = document.createElementNS(SVG_NS, 'line');
    piso.setAttribute('class', 'piso');
    piso.setAttribute('x1', 0); piso.setAttribute('x2', ancho);
    piso.setAttribute('y1', base + 0.5); piso.setAttribute('y2', base + 0.5);
    svg.appendChild(piso);
    caja.appendChild(svg);
  }

  function pintarCalendario(dias) {
    // Un cuadrito por dia del ultimo ano, como el de GitHub: columnas por
    // semana (de lunes a domingo) y el color segun lo manejado.
    const caja = $('activityCalendar');
    caja.innerHTML = '';
    const hoy = hoyLocal();
    const semanas = 53;
    const primero = new Date(lunesDe(hoy).getTime() - (semanas - 1) * 7 * DIA_MS);
    const kms = [...dias.values()].map((x) => x.distance_km).filter((k) => k > 0).sort((a, b) => a - b);
    // Cuatro tonos por cuartiles de lo propio: con umbrales fijos, alguien
    // que maneja 50 km por dia tendria todo en el tono mas bajo.
    const cuartil = (q) => kms.length ? kms[Math.min(kms.length - 1, Math.floor(q * kms.length))] : 0;
    const cortes = [cuartil(0.25), cuartil(0.5), cuartil(0.75)];
    const nivel = (km) => !km ? 0 : km <= cortes[0] ? 1 : km <= cortes[1] ? 2 : km <= cortes[2] ? 3 : 4;

    const lado = 11, aire = 2, izquierda = 0, arriba = 16;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + (izquierda + semanas * (lado + aire)) + ' ' + (arriba + 7 * (lado + aire)));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', t('calendarTitle'));
    let mesAnterior = -1;
    let ultimaEtiqueta = -10;
    for (let s = 0; s < semanas; s++) {
      for (let d = 0; d < 7; d++) {
        const fecha = new Date(primero.getTime() + (s * 7 + d) * DIA_MS);
        if (fecha > hoy) continue;
        const iso = isoDe(fecha);
        const x = dias.get(iso);
        const cuadro = document.createElementNS(SVG_NS, 'rect');
        cuadro.setAttribute('class', 'dia n' + nivel(x ? x.distance_km : 0));
        cuadro.setAttribute('x', izquierda + s * (lado + aire));
        cuadro.setAttribute('y', arriba + d * (lado + aire));
        cuadro.setAttribute('width', lado);
        cuadro.setAttribute('height', lado);
        cuadro.setAttribute('rx', 2);
        const titulo = document.createElementNS(SVG_NS, 'title');
        const cuando = fecha.toLocaleDateString(idioma, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
        titulo.textContent = x && (x.distance_km || x.trips)
          ? [cuando, distancia(x.distance_km), x.trips ? t('logbookCount', x.trips) : null].filter(Boolean).join(' · ')
          : cuando;
        cuadro.appendChild(titulo);
        svg.appendChild(cuadro);
        // El nombre del mes arriba de la primera semana que lo empieza.
        if (d === 0 && fecha.getUTCMonth() !== mesAnterior) {
          mesAnterior = fecha.getUTCMonth();
          // Una sola si quedan pegadas (el mes que empieza en la primera
          // columna y el siguiente, dos semanas despues: "sepoct").
          if (s < semanas - 2 && s - ultimaEtiqueta >= 3) {
            ultimaEtiqueta = s;
            const mes = document.createElementNS(SVG_NS, 'text');
            mes.setAttribute('x', izquierda + s * (lado + aire));
            mes.setAttribute('y', 10);
            mes.textContent = fecha.toLocaleDateString(idioma, { month: 'short', timeZone: 'UTC' });
            svg.appendChild(mes);
          }
        }
      }
    }
    caja.appendChild(svg);
    // En un celular el ano no entra: se desplaza de costado y arranca
    // mostrando lo ultimo.
    requestAnimationFrame(() => { caja.scrollLeft = caja.scrollWidth; });
    // La leyenda va afuera de lo que se desplaza: adentro, en un celular
    // quedaba fuera de la vista.
    const leyenda = $('activityLegend');
    leyenda.innerHTML = '';
    leyenda.appendChild(document.createTextNode(t('calLess')));
    for (let n = 0; n <= 4; n++) {
      const muestra = document.createElement('i');
      muestra.className = 'n' + n;
      leyenda.appendChild(muestra);
    }
    leyenda.appendChild(document.createTextNode(t('calMore')));
  }

  function pintarActividad() {
    const dias = porDia();
    const hay = [...dias.values()].some((x) => x.distance_km || x.trips);
    $('activityEmpty').hidden = hay;
    $('activityChart').hidden = !hay;
    $('activityCalendar').hidden = !hay;
    $('activityLegend').hidden = !hay;
    if (hay) {
      pintarGrafico(dias);
      pintarCalendario(dias);
    }
  }

  async function traerActividad() {
    // getTimezoneOffset da los minutos de la hora local a UTC (Buenos Aires
    // +180); la API pide lo contrario.
    const tz = -new Date().getTimezoneOffset();
    const { ok, datos } = await pedir('/trips/activity?tz=' + tz);
    if (!ok) return;
    actividad = datos.days || [];
    // Primero visible: el grafico se dibuja al ancho de la tarjeta.
    $('cardActivity').hidden = false;
    pintarActividad();
  }

  // ------------------------------------------------------------ logbook
  const VIAJES_POR_PAGINA = 10;
  let viajes = [];      // lo ya traido, para repintar sin volver a pedir
  let totales = [];
  let hayMasViajes = false;
  let totalLogbook = 0;
  let viajesPedidos = false;

  function filtrosDelLogbook() {
    const partes = [];
    if ($('filterGame').value) partes.push('game=' + encodeURIComponent($('filterGame').value));
    if ($('filterStatus').value) partes.push('status=' + encodeURIComponent($('filterStatus').value));
    if ($('filterKind').value) partes.push('kind=' + encodeURIComponent($('filterKind').value));
    const busqueda = $('filterSearch').value.trim();
    if (busqueda) partes.push('q=' + encodeURIComponent(busqueda));
    return partes;
  }

  function pintarViajes() {
    const lista = $('tripsList');
    lista.innerHTML = '';
    if (viajes.length) lista.appendChild(tablaViajes(viajes, pintarViajes));
    $('logbookCount').textContent = logbookPedido ? t('logbookCount', totalLogbook) : '';
    const cartel = $('tripsEmpty');
    cartel.hidden = !logbookPedido || viajes.length > 0;
    // Con filtros, "no hay viajes" seria mentira: hay, pero no de esos.
    cartel.textContent = filtrosDelLogbook().length ? t('logbookNoMatch')
      : t(totales.length ? 'tripsEmptyDriven' : 'tripsEmpty');
    $('btnMoreTrips').hidden = !hayMasViajes;
  }

  // Escribiendo en la busqueda salen varios pedidos seguidos y pueden volver
  // desordenados: vale solo la respuesta del ultimo.
  let pedidoDeViajes = 0;

  async function traerViajes(mas) {
    logbookPedido = true;
    const numero = ++pedidoDeViajes;
    const desde = mas ? viajes.length : 0;
    const consulta = ['limite=' + VIAJES_POR_PAGINA, 'desde=' + desde].concat(filtrosDelLogbook());
    const { ok, datos } = await pedir('/trips?' + consulta.join('&'));
    if (!ok || numero !== pedidoDeViajes) return;
    const nuevos = datos.trips || [];
    viajes = mas ? viajes.concat(nuevos) : nuevos;
    totalLogbook = datos.total != null ? datos.total : viajes.length;
    hayMasViajes = viajes.length < totalLogbook && nuevos.length === VIAJES_POR_PAGINA;
    pintarViajes();
  }

  async function traerTotales() {
    const { ok, datos } = await pedir('/sessions/totals');
    if (!ok) return;
    totales = datos.totals || [];
    pintarCinta();
    pintarRecientes();
  }

  function mostrarViajes() {
    // pintarCuenta() se vuelve a llamar al cambiar de idioma: ahi alcanza con
    // repintar lo que ya tenemos, sin pedir todo de nuevo ni perder las
    // paginas que la persona ya abrio.
    if (viajesPedidos) {
      pintarCinta(); pintarRecientes(); pintarResumen(); pintarViajes();
      if (actividad.length) pintarActividad();
      pintarLogros();
      traerActivo();
      mostrarPagina();
      return;
    }
    viajesPedidos = true;
    traerRecientes();
    traerTotales();
    traerResumen();
    traerActividad();
    traerActivo();
    traerLogros();
    mostrarPagina();
  }

  function olvidarViajes() {
    viajes = [];
    totales = [];
    recientes = [];
    hayMasViajes = false;
    totalLogbook = 0;
    viajesPedidos = false;
    logbookPedido = false;
    resumen = [];
    actividad = [];
    logros = [];
    Object.keys(mapaCache).forEach((k) => { delete mapaCache[k]; });
    Object.keys(anoCache).forEach((k) => { delete anoCache[k]; });
    $('cardDriving').hidden = true;
    $('cardRecentAch').hidden = true;
    $('cardRecent').hidden = true;
    $('cardActivity').hidden = true;
    $('cardStats').hidden = true;
    $('quickStats').hidden = true;
    $('tripsList').innerHTML = '';
  }

  function iniciar() {
    if (!dibujaBanderas()) document.documentElement.classList.add('sin-banderas');
    armarSelectorDeIdioma();
    armarSelectorDeUnidades();
    aplicarIdioma();
    mostrarErrorDeVuelta();
    $('usernameInput').addEventListener('input', alEscribirNombre);
    $('usernameForm').addEventListener('submit', guardarNombre);
    $('emailForm').addEventListener('submit', enviarMail);
    $('emailToSignup').addEventListener('click', () => cambiarModoMail('signup'));
    $('emailToReset').addEventListener('click', () => cambiarModoMail('reset'));
    $('emailToLogin').addEventListener('click', () => cambiarModoMail('login'));
    $('emailResend').addEventListener('click', reenviarCodigoMail);
    $('emailCancelLink').addEventListener('click', cancelarVinculoMail);
    $('btnChangeUsername').addEventListener('click', () => pedirNombre(usuario.username));
    $('publicToggle').addEventListener('change', cambiarPrivacidad);
    $('tripShared').addEventListener('change', cambiarCompartido);
    $('tripSignIn').addEventListener('click', () => {
      // Con volverAVtc: despues de entrar vuelve a este viaje.
      try {
        sessionStorage.setItem('truckdash_volver', JSON.stringify({ a: linkDeViaje(VIAJE), cuando: Date.now() }));
      } catch (e) {}
    });
    $('btnSignOut').addEventListener('click', cerrarSesion);
    $('btnSignOutAll').addEventListener('click', cerrarTodas);
    $('deviceForm').addEventListener('submit', vincularDispositivo);
    $('btnExport').addEventListener('click', exportarDatos);
    $('btnMoreTrips').addEventListener('click', () => traerViajes(true));
    $('btnExportCsv').addEventListener('click', exportarCsv);
    $('followForm').addEventListener('submit', seguirPorNombre);
    $('btnLinkApprove').addEventListener('click', aprobarVinculoPendiente);
    $('btnLinkCancel').addEventListener('click', cancelarVinculoPendiente);
    $('btnCopyPublic').addEventListener('click', () => {
      try {
        navigator.clipboard.writeText(linkPublico());
        avisar(t('linkCopied'), 'ok');
      } catch (e) { avisar(linkPublico(), 'ok'); }
    });
    ['filterGame', 'filterStatus', 'filterKind'].forEach((id) => {
      $(id).addEventListener('change', () => { viajes = []; traerViajes(false); });
    });
    let esperaBusqueda = null;
    $('filterSearch').addEventListener('input', () => {
      clearTimeout(esperaBusqueda);
      esperaBusqueda = setTimeout(() => { viajes = []; traerViajes(false); }, 350);
    });
    window.addEventListener('hashchange', () => { if (usuario) mostrarPagina(); });
    ['activityMetric', 'activityPeriod'].forEach((id) => {
      $(id).addEventListener('change', pintarActividad);
    });
    let esperaAncho = null;
    window.addEventListener('resize', () => {
      clearTimeout(esperaAncho);
      esperaAncho = setTimeout(() => { if (actividad.length) pintarActividad(); }, 200);
    });
    $('btnDelete').addEventListener('click', () => mostrarConfirmacionDeBorrado(true));
    $('btnDeleteCancel').addEventListener('click', () => mostrarConfirmacionDeBorrado(false));
    $('btnDeleteConfirm').addEventListener('click', borrarCuenta);
    cargar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
