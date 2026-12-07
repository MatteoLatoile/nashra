'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ChangeEvent as ReactChangeEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Pause, Play, X } from 'lucide-react';
import { useLanguage } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n';

/**
 * Nashra's walkthrough is deliberately read-only. It navigates and highlights current controls only; it must never
 * open a real editor, submit a form, connect an account,
 * publish to Telegram, remove a destination or change a setting.
 */
type Chapter = 'intro' | 'annonces' | 'telegram' | 'groupes' | 'agenda' | 'historique' | 'compte';
type Step = { id: string; chapter: Chapter; path: string; selector?: string };
const STEPS: readonly Step[] = [
  {
    "id": "welcome",
    "chapter": "intro",
    "path": "/dashboard"
  },
  {
    "id": "home",
    "chapter": "intro",
    "path": "/dashboard",
    "selector": ".page-heading"
  },
  {
    "id": "tgstatus",
    "chapter": "telegram",
    "path": "/telegram",
    "selector": "[data-tour=\"tg-account\"]"
  },
  {
    "id": "tglogin",
    "chapter": "telegram",
    "path": "/telegram",
    "selector": "[data-tour=\"tg-connect\"], [data-tour=\"tg-account\"]"
  },
  {
    "id": "tgimport",
    "chapter": "telegram",
    "path": "/telegram",
    "selector": "[data-tour=\"tg-import\"], [data-tour=\"tg-account\"]"
  },
  {
    "id": "tgauthorize",
    "chapter": "telegram",
    "path": "/telegram",
    "selector": "[data-tour=\"tg-destination\"], [data-tour=\"tg-account\"]"
  },
  {
    "id": "groups",
    "chapter": "groupes",
    "path": "/groupes",
    "selector": ".table-panel, .page-heading"
  },
  {
    "id": "library",
    "chapter": "annonces",
    "path": "/annonces",
    "selector": ".n12-library"
  },
  {
    "id": "search",
    "chapter": "annonces",
    "path": "/annonces",
    "selector": ".n12-controls"
  },
  {
    "id": "new",
    "chapter": "annonces",
    "path": "/annonces",
    "selector": ".n12-header-actions button"
  },
  {
    "id": "media",
    "chapter": "annonces",
    "path": "/annonces",
    "selector": ".n12-header-actions button"
  },
  {
    "id": "campaign",
    "chapter": "agenda",
    "path": "/campagnes",
    "selector": "[data-tour=\"campaign-create\"]"
  },
  {
    "id": "campaign-ad",
    "chapter": "agenda",
    "path": "/campagnes",
    "selector": "[data-tour=\"campaign-create\"]"
  },
  {
    "id": "campaign-targets",
    "chapter": "agenda",
    "path": "/campagnes",
    "selector": "[data-tour=\"campaign-create\"]"
  },
  {
    "id": "campaign-time",
    "chapter": "agenda",
    "path": "/campagnes",
    "selector": "[data-tour=\"campaign-create\"]"
  },
  {
    "id": "campaign-status",
    "chapter": "agenda",
    "path": "/campagnes",
    "selector": ".nc-section, .nc-empty"
  },
  {
    "id": "history",
    "chapter": "historique",
    "path": "/historique",
    "selector": ".n40-history-table, .page-heading"
  },
  {
    "id": "account",
    "chapter": "compte",
    "path": "/dashboard",
    "selector": ".na-avatar-trigger, .page-heading"
  },
  {
    "id": "language",
    "chapter": "compte",
    "path": "/parametres",
    "selector": "#langue, .page-heading"
  },
  {
    "id": "finish",
    "chapter": "intro",
    "path": "/dashboard"
  }
];
const COPY: Record<Locale, readonly (readonly [string,string])[]> = {
  "fr": [
    [
      "Votre première publication",
      "Connectez Telegram, choisissez vos destinations, préparez une annonce puis créez une campagne. Cette visite ne publie rien, ne modifie aucun brouillon et ne valide aucun formulaire."
    ],
    [
      "Votre espace en un coup d’œil",
      "L’accueil rassemble les raccourcis et les informations essentielles. Le tutoriel va maintenant ouvrir chaque véritable rubrique pour vous montrer ses commandes."
    ],
    [
      "Votre compte Telegram personnel",
      "Nashra utilise votre compte personnel Telegram. Cette page indique si votre session est connectée et vous permet de la gérer."
    ],
    [
      "Connexion et code Telegram",
      "Choisissez votre indicatif pays, entrez votre numéro, puis le code reçu par le canal indiqué. Respectez le délai avant de redemander un code. Si la double authentification est active, saisissez votre mot de passe Telegram."
    ],
    [
      "Importer un message existant",
      "Sélectionnez une conversation source et un message, puis utilisez l’importation pour récupérer son texte et ses photos compatibles dans la bibliothèque. L’importation n’envoie rien."
    ],
    [
      "Enregistrer un groupe autorisé",
      "Vous pouvez aussi choisir une conversation et confirmer que les règles de ce groupe vous autorisent à y publier. Cette déclaration ne remplace pas les permissions Telegram."
    ],
    [
      "Vos destinations",
      "Cette page réunit les groupes et canaux enregistrés, leur état d’autorisation et leur identifiant Telegram. Vous pourrez modifier ou retirer une destination."
    ],
    [
      "Bibliothèque d’annonces",
      "Toutes vos annonces sont ici : celles que vous créez et celles que vous importez depuis Telegram. Vous pourrez les reprendre autant de fois que nécessaire."
    ],
    [
      "Retrouver une annonce",
      "Recherchez par titre, contenu ou mot-clé. Votre bibliothèque reste facile à utiliser même lorsque vous avez beaucoup d’annonces."
    ],
    [
      "Créer une annonce",
      "Cliquez sur Nouvelle annonce après la visite. Choisissez un titre et une catégorie, rédigez le message, ajoutez éventuellement des médias, puis enregistrez-le dans votre bibliothèque."
    ],
    [
      "Photos ou vidéo",
      "Ajoutez jusqu’à dix photos ou une vidéo MP4, sans mélanger les deux. Prévisualisez votre annonce avant de l’enregistrer. Le tutoriel ne téléverse aucun fichier."
    ],
    [
      "Nouvelle campagne",
      "Ouvrez Nouvelle campagne pour suivre les trois étapes : Annonce, Destinations, Horaire. Un brouillon peut être repris plus tard. La visite n’ouvre pas l’éditeur et ne touche pas au brouillon."
    ],
    [
      "1/3 · Annonce",
      "Choisissez une annonce enregistrée ou écrivez directement votre message. Utilisez Suivant pour passer aux destinations."
    ],
    [
      "2/3 · Destinations",
      "Sélectionnez les groupes et canaux où vous êtes autorisé à publier. Vous pouvez choisir parmi vos conversations Telegram. Vérifiez chaque destination avant de continuer."
    ],
    [
      "3/3 · Horaire",
      "Choisissez Maintenant, Plus tard ou Régulièrement. Pour une récurrence, choisissez l’intervalle en jours, la première date, le fuseau et éventuellement une fin. Vérifiez le récapitulatif avant de confirmer."
    ],
    [
      "Suivre une campagne",
      "Les statuts distinguent les demandes en préparation, les programmations acceptées et celles nécessitant une vérification. Consultez les détails avant toute relance. Une programmation acceptée ne prouve pas la livraison."
    ],
    [
      "Historique des publications",
      "Retrouvez les résultats des envois immédiats et des programmations, groupe par groupe. Les statuts distinguent les envois confirmés, les échecs et les livraisons encore à vérifier."
    ],
    [
      "Votre avatar et le menu du compte",
      "Cliquez sur votre avatar pour retrouver le profil, les paramètres, la sécurité et le lien permettant de revoir ce guide."
    ],
    [
      "Langue de l’interface",
      "Choisissez parmi les onze langues ou laissez Nashra détecter celle de votre appareil. L’arabe et l’ourdou utilisent une interface de droite à gauche."
    ],
    [
      "Vous êtes prêt !",
      "Créez votre première campagne et vérifiez son résultat dans l’historique. Vous pouvez revoir la visite depuis le menu du compte à tout moment."
    ]
  ],
  "en": [
    [
      "Your first publication",
      "Connect Telegram, choose destinations, prepare an announcement and create a campaign. This tour does not publish, change drafts or submit forms."
    ],
    [
      "Your workspace at a glance",
      "Home gathers your essentials. This guide will open each actual page so you can see where the controls live."
    ],
    [
      "Your personal Telegram account",
      "Nashra uses your personal Telegram session. Check its connection status and manage it here."
    ],
    [
      "Connect and verify Telegram",
      "Select your country code, enter your phone number and the code delivered through the indicated channel. Wait before requesting another code. If two-step verification is enabled, enter your Telegram password."
    ],
    [
      "Import an existing message",
      "Choose a source chat and message to import its supported text and photos into the library. Importing never publishes."
    ],
    [
      "Save an authorized group",
      "Select a conversation and confirm you are permitted to post. Your declaration does not override Telegram permissions."
    ],
    [
      "Your destinations",
      "Review saved groups and channels, authorization states and numeric Telegram identifiers. Destinations can be edited or removed."
    ],
    [
      "Announcement library",
      "Your announcements live here, both created manually and imported from Telegram. Reuse them whenever needed."
    ],
    [
      "Find an announcement",
      "Search by title, text or keyword—even in a large library."
    ],
    [
      "Create an announcement",
      "Choose New announcement after the tour. Add a title, category, message and optional media, then save it to the library."
    ],
    [
      "Photos or video",
      "Add up to ten photos or one MP4 video, not both. Preview the announcement before saving. The tour never uploads files."
    ],
    [
      "New campaign",
      "Open New campaign and follow three steps: Announcement, Destinations, Time. You can resume a draft later. The tour does not open the editor or change drafts."
    ],
    [
      "1/3 · Announcement",
      "Choose a saved announcement or write your message directly. Select Next to move to destinations."
    ],
    [
      "2/3 · Destinations",
      "Select only groups and channels where you have permission to publish. You can pick from your Telegram conversations. Review each destination before continuing."
    ],
    [
      "3/3 · Time",
      "Choose Now, Later or Regularly. For recurring posts, set the interval in days, first date, time zone and optional end date. Review the summary before confirming."
    ],
    [
      "Track a campaign",
      "Statuses distinguish preparation, accepted scheduling and items needing review. Check details before retrying. An accepted schedule is not proof of delivery."
    ],
    [
      "Publishing history",
      "See actual publishing outcomes by destination, including confirmed posts, errors and deliveries pending verification."
    ],
    [
      "Avatar and account menu",
      "Open your avatar menu to find your profile, account settings, security and the option to replay this guide."
    ],
    [
      "Interface language",
      "Choose from eleven languages or use your device language. Arabic and Urdu use right-to-left layouts."
    ],
    [
      "You are ready!",
      "Create your first campaign and check its outcome in History. Replay the tour anytime from the account menu."
    ]
  ],
  "es": [
    [
      "Tu primera publicación",
      "Conecta Telegram, elige destinos, prepara un anuncio y crea una campaña. La guía no publica, modifica borradores ni envía formularios."
    ],
    [
      "Tu espacio de trabajo",
      "El inicio muestra la información y los accesos principales. Visitaremos cada página real."
    ],
    [
      "Tu Telegram personal",
      "Nashra usa tu cuenta personal. Aquí puedes ver el estado de la conexión."
    ],
    [
      "Conectar Telegram",
      "Elige el prefijo del país, introduce tu número y el código recibido por el canal indicado. Espera antes de pedir otro código. Si usas verificación en dos pasos, introduce tu contraseña."
    ],
    [
      "Importar un mensaje",
      "Elige chat y mensaje para importar texto y fotos compatibles sin publicar."
    ],
    [
      "Guardar grupo autorizado",
      "Confirma que tienes permiso para publicar en el grupo; esto no cambia sus permisos reales."
    ],
    [
      "Destinos",
      "Revisa grupos guardados, sus permisos e identificadores numéricos. Puedes editarlos o quitarlos."
    ],
    [
      "Biblioteca de anuncios",
      "Aquí están tus anuncios creados e importados desde Telegram, listos para reutilizar."
    ],
    [
      "Buscar un anuncio",
      "Encuentra anuncios por título, contenido o palabra clave."
    ],
    [
      "Crear un anuncio",
      "Después de la guía, pulsa Nuevo anuncio. Añade un título, categoría, texto y contenido multimedia opcional; guárdalo en la biblioteca."
    ],
    [
      "Fotos o vídeo",
      "Añade hasta diez fotos o un vídeo MP4, no ambos. Revisa la vista previa antes de guardar. La guía no sube archivos."
    ],
    [
      "Nueva campaña",
      "Abre Nueva campaña: Anuncio, Destinos y Horario. Puedes retomar un borrador más tarde. La guía no abre el editor ni modifica borradores."
    ],
    [
      "1/3 · Anuncio",
      "Elige un anuncio guardado o escribe un mensaje directamente. Pulsa Siguiente."
    ],
    [
      "2/3 · Destinos",
      "Selecciona solo grupos y canales donde tengas permiso para publicar. Puedes elegir conversaciones de Telegram. Revisa cada destino."
    ],
    [
      "3/3 · Horario",
      "Elige Ahora, Más tarde o Regularmente. Para repetir, indica el intervalo en días, primera fecha, zona horaria y fin opcional. Revisa el resumen antes de confirmar."
    ],
    [
      "Seguir una campaña",
      "Los estados distinguen preparación, programación aceptada y revisión necesaria. Consulta los detalles antes de reintentar. Una programación aceptada no prueba la entrega."
    ],
    [
      "Historial de publicaciones",
      "Consulta envíos confirmados, errores y resultados pendientes de verificar por grupo."
    ],
    [
      "Avatar y menú",
      "Accede al perfil, la configuración y la opción de repetir la visita."
    ],
    [
      "Idioma de la interfaz",
      "Elige entre once idiomas o detecta el del dispositivo; árabe y urdu usan RTL."
    ],
    [
      "¡Todo listo!",
      "Crea tu primera campaña y consulta el resultado en el historial. Repite la guía desde el menú de cuenta."
    ]
  ],
  "it": [
    [
      "La tua prima pubblicazione",
      "Collega Telegram, scegli le destinazioni, prepara un annuncio e crea una campagna. La guida non pubblica, modifica bozze o invia moduli."
    ],
    [
      "La tua area di lavoro",
      "La home raccoglie informazioni e scorciatoie. Visiteremo le pagine reali."
    ],
    [
      "Il tuo Telegram personale",
      "Nashra usa il tuo account personale. Qui controlli la connessione."
    ],
    [
      "Collegare Telegram",
      "Scegli il prefisso nazionale, inserisci numero e codice ricevuto tramite il canale indicato. Attendi prima di richiederne un altro. Se attiva, usa la password della verifica in due passaggi."
    ],
    [
      "Importare un messaggio",
      "Seleziona chat e messaggio per importare testo e foto compatibili senza pubblicare."
    ],
    [
      "Gruppo autorizzato",
      "Conferma che le regole permettono di pubblicare. Questo non cambia i permessi Telegram."
    ],
    [
      "Destinazioni",
      "Controlla gruppi registrati, permessi e ID numerici. Puoi modificarli o rimuoverli."
    ],
    [
      "Libreria degli annunci",
      "Qui trovi gli annunci creati o importati da Telegram da riutilizzare."
    ],
    [
      "Cercare un annuncio",
      "Cerca per titolo, testo o parola chiave."
    ],
    [
      "Crea un annuncio",
      "Dopo la guida, scegli Nuovo annuncio. Aggiungi titolo, categoria, testo e media facoltativi; salva nella biblioteca."
    ],
    [
      "Foto o video",
      "Aggiungi fino a dieci foto oppure un video MP4, non entrambi. Controlla l’anteprima prima di salvare. La guida non carica file."
    ],
    [
      "Nuova campagna",
      "Apri Nuova campagna: Annuncio, Destinazioni, Orario. Puoi riprendere la bozza in seguito. La guida non apre l’editor né cambia bozze."
    ],
    [
      "1/3 · Annuncio",
      "Scegli un annuncio salvato o scrivi direttamente il messaggio. Premi Avanti."
    ],
    [
      "2/3 · Destinazioni",
      "Scegli solo gruppi e canali in cui puoi pubblicare. Puoi selezionarli dalle conversazioni Telegram. Controlla ogni destinazione."
    ],
    [
      "3/3 · Orario",
      "Scegli Ora, Più tardi o Regolarmente. Per ripetere, imposta intervallo in giorni, prima data, fuso orario ed eventuale termine. Controlla il riepilogo."
    ],
    [
      "Segui una campagna",
      "Gli stati distinguono preparazione, programmazione accettata e verifica necessaria. Controlla i dettagli prima di riprovare. L’accettazione non prova la consegna."
    ],
    [
      "Cronologia",
      "Vedi invii confermati, errori e risultati da verificare per gruppo."
    ],
    [
      "Avatar e menu",
      "Apri profilo, impostazioni, sicurezza e ripeti il tutorial."
    ],
    [
      "Lingua dell'interfaccia",
      "Scegli una delle undici lingue o usa quella del dispositivo; arabo e urdu hanno RTL."
    ],
    [
      "Sei pronto!",
      "Crea la prima campagna e verifica il risultato nella cronologia. Ripeti la guida dal menu account."
    ]
  ],
  "de": [
    [
      "Deine erste Veröffentlichung",
      "Verbinde Telegram, wähle Ziele, bereite eine Anzeige vor und erstelle eine Kampagne. Die Tour veröffentlicht nichts, ändert keine Entwürfe und sendet keine Formulare."
    ],
    [
      "Dein Arbeitsbereich",
      "Auf der Startseite stehen die wichtigsten Informationen und Verknüpfungen. Wir besuchen die echten Seiten."
    ],
    [
      "Persönliches Telegram",
      "Nashra nutzt dein persönliches Konto. Hier siehst du den Verbindungsstatus."
    ],
    [
      "Telegram verbinden",
      "Wähle die Ländervorwahl und gib Nummer und erhaltenen Code ein. Beachte die Wartezeit vor einem neuen Code. Bei aktiver Zwei-Schritt-Verifizierung gib das Telegram-Passwort ein."
    ],
    [
      "Nachricht importieren",
      "Wähle Chat und Nachricht, um Text und unterstützte Fotos ohne Veröffentlichung zu übernehmen."
    ],
    [
      "Erlaubte Gruppe speichern",
      "Bestätige nur echte Erlaubnis. Das ändert keine Telegram-Berechtigungen."
    ],
    [
      "Ziele",
      "Sieh gespeicherte Gruppen, Berechtigungen und numerische Kennungen. Einträge sind bearbeitbar."
    ],
    [
      "Anzeigenbibliothek",
      "Hier liegen selbst erstellte und aus Telegram importierte Anzeigen zur Wiederverwendung."
    ],
    [
      "Anzeige suchen",
      "Suche nach Titel, Text oder Stichwort."
    ],
    [
      "Anzeige erstellen",
      "Wähle nach der Tour Neue Anzeige. Füge Titel, Kategorie, Text und optionale Medien hinzu und speichere in der Bibliothek."
    ],
    [
      "Fotos oder Video",
      "Füge bis zu zehn Fotos oder ein MP4-Video hinzu, nicht beides. Prüfe die Vorschau vor dem Speichern. Die Tour lädt keine Dateien hoch."
    ],
    [
      "Neue Kampagne",
      "Öffne Neue Kampagne: Anzeige, Ziele, Zeitpunkt. Entwürfe können später fortgesetzt werden. Die Tour öffnet den Editor nicht und ändert keine Entwürfe."
    ],
    [
      "1/3 · Anzeige",
      "Wähle eine gespeicherte Anzeige oder schreibe direkt eine Nachricht. Wähle Weiter."
    ],
    [
      "2/3 · Ziele",
      "Wähle nur Gruppen und Kanäle mit Veröffentlichungsberechtigung. Du kannst Telegram-Chats auswählen. Prüfe jedes Ziel."
    ],
    [
      "3/3 · Zeitpunkt",
      "Wähle Jetzt, Später oder Regelmäßig. Setze bei Wiederholungen Intervall in Tagen, erstes Datum, Zeitzone und optionales Ende. Prüfe die Zusammenfassung."
    ],
    [
      "Kampagne verfolgen",
      "Status unterscheiden Vorbereitung, akzeptierte Planung und Prüfbedarf. Prüfe Details vor erneutem Versuch. Akzeptierte Planung beweist keine Zustellung."
    ],
    [
      "Verlauf",
      "Sieh bestätigte Sendungen, Fehler und noch zu prüfende Ergebnisse pro Gruppe."
    ],
    [
      "Avatar und Konto",
      "Über das Avatar-Menü erreichst du Profil, Einstellungen und diese Tour."
    ],
    [
      "Sprache",
      "Wähle aus elf Sprachen oder der Gerätesprache. Arabisch und Urdu nutzen RTL."
    ],
    [
      "Du bist bereit!",
      "Erstelle die erste Kampagne und prüfe das Ergebnis im Verlauf. Starte die Tour erneut im Kontomenü."
    ]
  ],
  "ar": [
    [
      "منشورك الأول",
      "اربط تيليجرام واختر الوجهات وجهز إعلاناً ثم أنشئ حملة. لا تنشر الجولة شيئاً ولا تعدّل المسودات ولا ترسل النماذج."
    ],
    [
      "نظرة على المساحة",
      "تعرض الصفحة الرئيسية المعلومات المهمة والاختصارات. سنزور كل صفحة ونتعرف على أدواتها."
    ],
    [
      "حساب تيليجرام الشخصي",
      "تستخدم نشرة حسابك الشخصي. تحقق هنا من حالة الاتصال وإدارته."
    ],
    [
      "ربط تيليجرام",
      "اختر رمز الدولة وأدخل رقم هاتفك ثم الرمز الذي وصلك عبر القناة المحددة. انتظر قبل طلب رمز جديد. إذا كان التحقق بخطوتين مفعلاً فأدخل كلمة مرور تيليجرام."
    ],
    [
      "استيراد رسالة",
      "اختر المحادثة والرسالة لاستيراد النص والصور المتاحة إلى المكتبة دون نشر."
    ],
    [
      "حفظ مجموعة مصرح بها",
      "حدد مجموعة وأكد أن قواعدها تسمح بالنشر؛ لا يغير هذا صلاحيات تيليجرام."
    ],
    [
      "وجهات النشر",
      "راجع المجموعات والقنوات المسجلة ومعرفاتها وحالة التصريح. يمكنك تعديلها أو حذفها."
    ],
    [
      "مكتبة الإعلانات",
      "تجد هنا الإعلانات التي أنشأتها أو استوردتها من تيليجرام لتعيد استخدامها متى شئت."
    ],
    [
      "البحث عن إعلان",
      "ابحث بالعنوان أو النص أو الكلمات المفتاحية للوصول إلى إعلانك بسهولة."
    ],
    [
      "إنشاء إعلان",
      "بعد الجولة اضغط على إعلان جديد. أضف عنواناً وفئة ونصاً ووسائط اختيارية ثم احفظ الإعلان في المكتبة."
    ],
    [
      "صور أو فيديو",
      "أضف حتى عشر صور أو فيديو MP4 واحداً، دون الجمع بينهما. راجع المعاينة قبل الحفظ. لا ترفع الجولة ملفات."
    ],
    [
      "حملة جديدة",
      "افتح حملة جديدة واتبع ثلاث خطوات: الإعلان، الوجهات، الموعد. يمكنك متابعة المسودة لاحقاً. لا تفتح الجولة المحرر ولا تعدّل المسودات."
    ],
    [
      "١/٣ · الإعلان",
      "اختر إعلاناً محفوظاً أو اكتب الرسالة مباشرة. اضغط التالي."
    ],
    [
      "٢/٣ · الوجهات",
      "اختر فقط المجموعات والقنوات التي تملك إذن النشر فيها. يمكنك الاختيار من محادثات تيليجرام. راجع كل وجهة."
    ],
    [
      "٣/٣ · الموعد",
      "اختر الآن أو لاحقاً أو بانتظام. للتكرار حدد الفاصل بالأيام والتاريخ الأول والمنطقة الزمنية ونهاية اختيارية. راجع الملخص قبل التأكيد."
    ],
    [
      "متابعة الحملة",
      "توضح الحالات الطلبات قيد الإعداد والجدولة المقبولة وما يحتاج إلى تحقق. راجع التفاصيل قبل إعادة المحاولة. قبول الجدولة لا يثبت التسليم."
    ],
    [
      "سجل النشر",
      "اطلع على النتائج الفعلية حسب المجموعة: المرسل والأخطاء وما ينتظر التحقق."
    ],
    [
      "الصورة الشخصية والقائمة",
      "افتح صورتك للوصول إلى الملف والإعدادات والأمان وإعادة الجولة."
    ],
    [
      "لغة الواجهة",
      "اختر من إحدى عشرة لغة أو اكتشف لغة الجهاز تلقائيًا. العربية والأردية من اليمين لليسار."
    ],
    [
      "أنت جاهز!",
      "أنشئ حملتك الأولى وتحقق من النتيجة في السجل. يمكنك إعادة الجولة من قائمة الحساب."
    ]
  ],
  "ru": [
    [
      "Первая публикация",
      "Подключите Telegram, выберите получателей, подготовьте объявление и создайте кампанию. Тур ничего не публикует, не меняет черновики и не отправляет формы."
    ],
    [
      "Главная страница",
      "Здесь находятся главное и быстрые действия. Мы посетим реальные разделы приложения."
    ],
    [
      "Личный Telegram",
      "Nashra работает через ваш личный аккаунт. Здесь видно состояние подключения."
    ],
    [
      "Подключение Telegram",
      "Выберите код страны, введите номер и полученный код. Подождите перед повторным запросом. При двухэтапной проверке введите пароль Telegram."
    ],
    [
      "Импорт сообщения",
      "Выберите чат и сообщение для переноса текста и доступных фотографий без публикации."
    ],
    [
      "Разрешённая группа",
      "Добавьте чат только если правила позволяют писать туда. Подтверждение не меняет права Telegram."
    ],
    [
      "Направления публикации",
      "Проверьте сохранённые группы, числовые ID и разрешения. Записи можно редактировать."
    ],
    [
      "Библиотека объявлений",
      "Здесь хранятся ваши объявления и записи, импортированные из Telegram."
    ],
    [
      "Поиск объявления",
      "Ищите по заголовку, содержимому или ключевому слову."
    ],
    [
      "Создание объявления",
      "После тура выберите новое объявление. Добавьте заголовок, категорию, текст и при необходимости медиа, затем сохраните в библиотеке."
    ],
    [
      "Фото или видео",
      "Добавьте до десяти фото или одно видео MP4, но не оба вида. Просмотрите объявление перед сохранением. Тур не загружает файлы."
    ],
    [
      "Новая кампания",
      "Откройте новую кампанию: объявление, получатели, время. Черновик можно продолжить позже. Тур не открывает редактор и не меняет черновики."
    ],
    [
      "1/3 · Объявление",
      "Выберите сохранённое объявление или напишите сообщение. Нажмите Далее."
    ],
    [
      "2/3 · Получатели",
      "Выберите только группы и каналы, где вам разрешено публиковать. Можно выбрать чаты Telegram. Проверьте каждый пункт."
    ],
    [
      "3/3 · Время",
      "Выберите сейчас, позже или регулярно. Для повторения задайте интервал в днях, первую дату, часовой пояс и необязательную дату окончания. Проверьте итог."
    ],
    [
      "Отслеживание кампании",
      "Статусы различают подготовку, принятую запись и необходимость проверки. Изучите детали перед повтором. Принятое расписание не доказывает доставку."
    ],
    [
      "История публикаций",
      "Здесь видны подтверждённые отправки, ошибки и результаты, требующие проверки."
    ],
    [
      "Аватар и меню",
      "Через аватар открываются профиль, настройки, безопасность и повторный тур."
    ],
    [
      "Язык интерфейса",
      "Выберите один из 11 языков или определение по устройству. Для арабского и урду включён RTL."
    ],
    [
      "Всё готово!",
      "Создайте первую кампанию и проверьте результат в истории. Тур доступен в меню аккаунта."
    ]
  ],
  "id": [
    [
      "Publikasi pertama",
      "Hubungkan Telegram, pilih tujuan, siapkan pengumuman dan buat kampanye. Tur tidak memublikasikan, mengubah draf, atau mengirim formulir."
    ],
    [
      "Ruang kerja Anda",
      "Beranda menampilkan informasi dan pintasan penting. Kita akan membuka halaman yang sebenarnya."
    ],
    [
      "Telegram pribadi Anda",
      "Nashra menggunakan akun Telegram pribadi. Periksa status koneksinya di sini."
    ],
    [
      "Hubungkan Telegram",
      "Pilih kode negara, masukkan nomor dan kode yang diterima melalui saluran yang ditampilkan. Tunggu sebelum meminta kode baru. Jika verifikasi dua langkah aktif, masukkan kata sandi Telegram."
    ],
    [
      "Impor pesan",
      "Pilih percakapan dan pesan untuk mengimpor teks dan foto yang didukung tanpa mengirimnya."
    ],
    [
      "Simpan grup berizin",
      "Konfirmasikan bahwa aturan grup mengizinkan Anda mengirim. Ini tidak mengubah izin Telegram."
    ],
    [
      "Tujuan penerbitan",
      "Lihat grup tersimpan, izin, dan ID numeriknya. Anda dapat mengedit atau menghapus tujuan."
    ],
    [
      "Pustaka pengumuman",
      "Semua pengumuman yang dibuat atau diimpor dari Telegram tersedia di sini."
    ],
    [
      "Cari pengumuman",
      "Cari berdasarkan judul, isi, atau kata kunci."
    ],
    [
      "Buat pengumuman",
      "Setelah tur, pilih Pengumuman baru. Tambahkan judul, kategori, pesan dan media opsional, lalu simpan ke pustaka."
    ],
    [
      "Foto atau video",
      "Tambahkan hingga sepuluh foto atau satu video MP4, bukan keduanya. Periksa pratinjau sebelum menyimpan. Tur tidak mengunggah berkas."
    ],
    [
      "Kampanye baru",
      "Buka Kampanye baru dengan tiga langkah: Pengumuman, Tujuan, Waktu. Draf dapat dilanjutkan nanti. Tur tidak membuka editor atau mengubah draf."
    ],
    [
      "1/3 · Pengumuman",
      "Pilih pengumuman tersimpan atau tulis pesan langsung. Pilih Berikutnya."
    ],
    [
      "2/3 · Tujuan",
      "Pilih hanya grup dan kanal yang mengizinkan Anda memublikasikan. Anda dapat memilih percakapan Telegram. Periksa setiap tujuan."
    ],
    [
      "3/3 · Waktu",
      "Pilih Sekarang, Nanti atau Berkala. Untuk pengulangan, atur interval hari, tanggal pertama, zona waktu, dan akhir opsional. Periksa ringkasan."
    ],
    [
      "Pantau kampanye",
      "Status membedakan persiapan, jadwal diterima, dan hasil yang perlu ditinjau. Periksa detail sebelum mencoba lagi. Jadwal diterima bukan bukti pengiriman."
    ],
    [
      "Riwayat penerbitan",
      "Lihat pengiriman terkonfirmasi, kesalahan, dan status yang masih perlu diperiksa."
    ],
    [
      "Avatar dan menu akun",
      "Buka profil, pengaturan, keamanan, atau ulangi panduan melalui avatar."
    ],
    [
      "Bahasa antarmuka",
      "Pilih salah satu dari 11 bahasa atau deteksi perangkat. Arab dan Urdu menggunakan RTL."
    ],
    [
      "Anda siap!",
      "Buat kampanye pertama dan periksa hasil di riwayat. Ulangi tur dari menu akun."
    ]
  ],
  "fil": [
    [
      "Unang publikasyon",
      "Ikonekta ang Telegram, pumili ng destinasyon, maghanda ng anunsyo at gumawa ng kampanya. Hindi nagpo-post, nagbabago ng draft o nagsusumite ng form ang gabay."
    ],
    [
      "Iyong workspace",
      "Makikita sa home ang mahahalagang impormasyon at shortcut. Bibisitahin natin ang totoong mga pahina."
    ],
    [
      "Personal na Telegram",
      "Personal na Telegram account mo ang ginagamit. Tingnan dito ang koneksyon."
    ],
    [
      "Ikonekta ang Telegram",
      "Piliin ang country code, ilagay ang numero at natanggap na code. Maghintay bago humiling ng bagong code. Kung may two-step verification, ilagay ang password ng Telegram."
    ],
    [
      "Mag-import ng mensahe",
      "Piliin ang chat at mensahe para kunin ang text at angkop na larawan nang walang pag-post."
    ],
    [
      "Awtorisadong grupo",
      "Kumpirmahing pinapayagan kang mag-post; hindi nito binabago ang pahintulot ng Telegram."
    ],
    [
      "Mga destinasyon",
      "Tingnan ang naka-save na grupo, pahintulot at numerong ID. Puwedeng baguhin o alisin."
    ],
    [
      "Library ng anunsyo",
      "Narito ang mga ginawa at inangkat na anunsyo mula sa Telegram."
    ],
    [
      "Maghanap ng anunsyo",
      "Maghanap gamit ang pamagat, nilalaman o keyword."
    ],
    [
      "Gumawa ng anunsyo",
      "Pagkatapos ng gabay, piliin ang Bagong anunsyo. Magdagdag ng pamagat, kategorya, mensahe at opsyonal na media, at i-save sa library."
    ],
    [
      "Mga larawan o video",
      "Magdagdag ng hanggang sampung larawan o isang MP4 video, hindi pareho. Tingnan ang preview bago i-save. Hindi nag-a-upload ang gabay."
    ],
    [
      "Bagong kampanya",
      "Buksan ang Bagong kampanya: Anunsyo, Destinasyon, Oras. Maaaring ipagpatuloy ang draft mamaya. Hindi binubuksan ng gabay ang editor o binabago ang draft."
    ],
    [
      "1/3 · Anunsyo",
      "Pumili ng naka-save na anunsyo o direktang magsulat ng mensahe. Piliin ang Susunod."
    ],
    [
      "2/3 · Destinasyon",
      "Piliin lamang ang mga grupong at channel na may pahintulot kang mag-post. Maaaring pumili mula sa Telegram conversations. Suriin bawat destinasyon."
    ],
    [
      "3/3 · Oras",
      "Piliin Ngayon, Mamaya o Regular. Para sa pag-uulit, itakda ang pagitan sa araw, unang petsa, time zone at opsyonal na wakas. Suriin ang buod."
    ],
    [
      "Subaybayan ang kampanya",
      "Ipinapakita ng status ang paghahanda, tinanggap na iskedyul at kailangang suriin. Tingnan ang detalye bago ulitin. Ang tinanggap na iskedyul ay hindi patunay ng delivery."
    ],
    [
      "Kasaysayan ng post",
      "Makikita ang kumpirmadong post, error at mga resultang kailangan pang i-verify."
    ],
    [
      "Avatar at account menu",
      "Buksan ang profile, settings, seguridad at ulitin ang gabay."
    ],
    [
      "Wika ng interface",
      "Pumili mula sa labing-isang wika o gamitin ang wika ng device. RTL ang Arabic at Urdu."
    ],
    [
      "Handa ka na!",
      "Gawin ang unang kampanya at suriin sa history. Ulitin ang gabay mula sa account menu."
    ]
  ],
  "tr": [
    [
      "İlk yayınınız",
      "Telegram’ı bağlayın, hedefleri seçin, ilan hazırlayın ve kampanya oluşturun. Tur yayın yapmaz, taslak değiştirmez ve form göndermez."
    ],
    [
      "Çalışma alanınız",
      "Ana sayfa temel bilgileri ve kısayolları gösterir. Gerçek sayfaları birlikte gezeceğiz."
    ],
    [
      "Kişisel Telegram",
      "Nashra kişisel Telegram hesabınızı kullanır. Bağlantı durumunu burada görün."
    ],
    [
      "Telegram’ı bağlayın",
      "Ülke kodunu seçin, numaranızı ve belirtilen kanaldan gelen kodu girin. Yeni kod istemeden bekleyin. İki adımlı doğrulama açıksa Telegram şifrenizi girin."
    ],
    [
      "Mesaj içe aktarma",
      "Sohbet ve mesaj seçerek desteklenen metin ve fotoğrafları yayınlamadan aktarın."
    ],
    [
      "İzinli grubu kaydetme",
      "Kuralların paylaşmaya izin verdiğini doğrulayın. Bu işlem Telegram yetkilerini değiştirmez."
    ],
    [
      "Hedefler",
      "Kayıtlı grupları, izinleri ve sayısal kimlikleri görün; düzenleyin veya kaldırın."
    ],
    [
      "İlan kitaplığı",
      "Oluşturduğunuz veya Telegram'dan içe aktardığınız ilanlar burada saklanır."
    ],
    [
      "İlan arama",
      "Başlık, metin veya anahtar kelime ile arama yapın."
    ],
    [
      "İlan oluşturun",
      "Turdan sonra Yeni ilanı seçin. Başlık, kategori, mesaj ve isteğe bağlı medya ekleyip kütüphaneye kaydedin."
    ],
    [
      "Fotoğraf veya video",
      "En fazla on fotoğraf ya da bir MP4 video ekleyin, ikisini birlikte değil. Kaydetmeden önce önizleyin. Tur dosya yüklemez."
    ],
    [
      "Yeni kampanya",
      "Yeni kampanya üç adım içerir: İlan, Hedefler, Zaman. Taslağa sonra devam edebilirsiniz. Tur düzenleyiciyi açmaz ve taslakları değiştirmez."
    ],
    [
      "1/3 · İlan",
      "Kayıtlı ilanı seçin veya doğrudan mesaj yazın. İleri’yi seçin."
    ],
    [
      "2/3 · Hedefler",
      "Yalnızca yayın izniniz olan grup ve kanalları seçin. Telegram görüşmelerinizden seçim yapabilirsiniz. Her hedefi kontrol edin."
    ],
    [
      "3/3 · Zaman",
      "Şimdi, Daha sonra veya Düzenli seçeneklerinden birini seçin. Tekrar için gün aralığını, ilk tarihi, saat dilimini ve isteğe bağlı bitişi ayarlayın. Özeti kontrol edin."
    ],
    [
      "Kampanyayı takip edin",
      "Durumlar hazırlık, kabul edilen planlama ve inceleme gerektiğini ayırır. Tekrar denemeden önce ayrıntıları kontrol edin. Kabul edilen plan teslim kanıtı değildir."
    ],
    [
      "Yayın geçmişi",
      "Onaylanmış gönderimler, hatalar ve doğrulanması gereken sonuçlar burada."
    ],
    [
      "Avatar ve hesap menüsü",
      "Profil, ayarlar, güvenlik ve turu tekrar başlatma burada."
    ],
    [
      "Arayüz dili",
      "On bir dil arasından seçim yapın veya cihaz dilini kullanın. Arapça ve Urduca RTL'dir."
    ],
    [
      "Hazırsınız!",
      "İlk kampanyanızı oluşturup geçmişten sonucu kontrol edin. Turu hesap menüsünden tekrar açın."
    ]
  ],
  "ur": [
    [
      "آپ کی پہلی اشاعت",
      "ٹیلیگرام جوڑیں، منزلیں منتخب کریں، اعلان تیار کریں اور مہم بنائیں۔ یہ رہنما کچھ شائع نہیں کرتا، مسودے نہیں بدلتا اور فارم جمع نہیں کرتا۔"
    ],
    [
      "آپ کا ورک اسپیس",
      "مرکزی صفحہ اہم معلومات اور شارٹ کٹس دکھاتا ہے۔ ہم اصل صفحات دیکھیں گے۔"
    ],
    [
      "ذاتی ٹیلیگرام",
      "نشرہ آپ کا ذاتی ٹیلیگرام اکاؤنٹ استعمال کرتا ہے۔ یہاں کنکشن دیکھیں۔"
    ],
    [
      "ٹیلیگرام جوڑیں",
      "ملک کا کوڈ منتخب کریں، اپنا نمبر اور بتائے گئے ذریعے سے موصول کوڈ درج کریں۔ نیا کوڈ مانگنے سے پہلے انتظار کریں۔ دو مرحلہ تصدیق فعال ہو تو ٹیلیگرام پاس ورڈ درج کریں۔"
    ],
    [
      "پیغام درآمد کریں",
      "گفتگو اور پیغام منتخب کر کے متن اور دستیاب تصاویر لائبریری میں لائیں، بغیر پوسٹ کیے۔"
    ],
    [
      "مجاز گروپ محفوظ کریں",
      "صرف اسی گروپ کو مجاز قرار دیں جہاں آپ کو اجازت ہو۔ اس سے ٹیلیگرام کی اجازت نہیں بدلتی۔"
    ],
    [
      "منزلیں",
      "محفوظ گروپس، اجازت اور عددی شناخت دیکھیں۔ ترمیم یا حذف بھی کر سکتے ہیں۔"
    ],
    [
      "اعلانات کی لائبریری",
      "آپ کے بنائے ہوئے اور ٹیلیگرام سے درآمد شدہ اعلانات یہاں محفوظ ہوتے ہیں۔"
    ],
    [
      "اعلان تلاش کریں",
      "عنوان، متن یا کلیدی لفظ سے تلاش کریں۔"
    ],
    [
      "اعلان بنائیں",
      "رہنما کے بعد نیا اعلان منتخب کریں۔ عنوان، زمرہ، متن اور اختیاری میڈیا شامل کرکے لائبریری میں محفوظ کریں۔"
    ],
    [
      "تصاویر یا ویڈیو",
      "دس تصاویر تک یا ایک MP4 ویڈیو شامل کریں، دونوں نہیں۔ محفوظ کرنے سے پہلے پیش منظر دیکھیں۔ رہنما فائل اپ لوڈ نہیں کرتا۔"
    ],
    [
      "نئی مہم",
      "نئی مہم کے تین مراحل ہیں: اعلان، منزلیں، وقت۔ مسودہ بعد میں جاری رکھا جا سکتا ہے۔ رہنما ایڈیٹر نہیں کھولتا اور مسودے نہیں بدلتا۔"
    ],
    [
      "۱/۳ · اعلان",
      "محفوظ اعلان منتخب کریں یا براہ راست پیغام لکھیں۔ اگلا دبائیں۔"
    ],
    [
      "۲/۳ · منزلیں",
      "صرف وہ گروپس اور چینلز منتخب کریں جہاں اشاعت کی اجازت ہے۔ ٹیلیگرام گفتگو سے انتخاب کر سکتے ہیں۔ ہر منزل چیک کریں۔"
    ],
    [
      "۳/۳ · وقت",
      "ابھی، بعد میں یا باقاعدگی سے منتخب کریں۔ تکرار کے لیے دنوں کا وقفہ، پہلی تاریخ، ٹائم زون اور اختیاری اختتام مقرر کریں۔ خلاصہ دیکھیں۔"
    ],
    [
      "مہم کی نگرانی",
      "حالت سے تیاری، منظور شدہ شیڈول اور ضروری جانچ میں فرق معلوم ہوتا ہے۔ دوبارہ کوشش سے پہلے تفصیلات دیکھیں۔ شیڈول کی منظوری ترسیل کا ثبوت نہیں۔"
    ],
    [
      "اشاعت کی تاریخ",
      "تصدیق شدہ پوسٹس، غلطیاں اور تصدیق کے منتظر نتائج دیکھیں۔"
    ],
    [
      "اوتار اور اکاؤنٹ مینو",
      "پروفائل، سیٹنگز، سیکیورٹی اور رہنمائی دوبارہ کھولیں۔"
    ],
    [
      "انٹرفیس کی زبان",
      "گیارہ زبانوں میں سے منتخب کریں یا ڈیوائس کی زبان استعمال کریں۔ عربی اور اردو RTL ہیں۔"
    ],
    [
      "آپ تیار ہیں!",
      "پہلی مہم بنائیں اور ہسٹری میں نتیجہ دیکھیں۔ اکاؤنٹ مینو سے رہنما دوبارہ کھولیں۔"
    ]
  ]
};
const CHAPTERS: readonly Chapter[] = ['intro', 'annonces', 'telegram', 'groupes', 'agenda', 'historique', 'compte'];

type Labels = {
  chapters: Record<Chapter, string>;
  previous: string;
  next: string;
  done: string;
  skip: string;
  pause: string;
  resume: string;
  explore: string;
  step: string;
  missing: string;
  readOnly: string;
  replay: string;
};
const LABELS: Record<Locale, Labels> = {
  fr: { chapters: {intro:'Bienvenue',annonces:'Annonces',telegram:'Telegram',groupes:'Groupes',agenda:'Campagnes',historique:'Historique',compte:'Mon compte'}, previous:'Précédent',next:'Suivant',done:'Terminer',skip:'Passer',pause:'Pause',resume:'Reprendre',explore:'Essayer moi-même',step:'Étape',missing:'Cette commande apparaît lorsque les éléments nécessaires sont configurés. Vous pouvez poursuivre la visite.',readOnly:'Visite guidée · aucun envoi ni sauvegarde automatique',replay:'Revoir le tutoriel' },
  en: { chapters:{intro:'Welcome',annonces:'Announcements',telegram:'Telegram',groupes:'Groups',agenda:'Campaigns',historique:'History',compte:'Account'},previous:'Back',next:'Next',done:'Finish',skip:'Skip',pause:'Pause',resume:'Resume',explore:'Try it myself',step:'Step',missing:'This control appears once the required items are set up. You can continue the tour.',readOnly:'Guided tour · no publishing or automatic saving',replay:'Replay the tour' },
  ar: { chapters:{intro:'مرحبًا',annonces:'الإعلانات',telegram:'تيليجرام',groupes:'المجموعات',agenda:'الحملات',historique:'السجل',compte:'حسابي'},previous:'السابق',next:'التالي',done:'إنهاء',skip:'تخطي',pause:'إيقاف مؤقت',resume:'متابعة',explore:'التجربة بنفسي',step:'الخطوة',missing:'يظهر هذا الخيار بعد إعداد العناصر المطلوبة. يمكنك متابعة الجولة.',readOnly:'جولة إرشادية · دون نشر أو حفظ تلقائي',replay:'إعادة الجولة' },
  ru: { chapters:{intro:'Начало',annonces:'Объявления',telegram:'Telegram',groupes:'Группы',agenda:'Кампании',historique:'История',compte:'Аккаунт'},previous:'Назад',next:'Далее',done:'Завершить',skip:'Пропустить',pause:'Пауза',resume:'Продолжить',explore:'Попробовать',step:'Шаг',missing:'Этот элемент появится после необходимой настройки. Вы можете продолжить.',readOnly:'Обзор · без публикации и автосохранения',replay:'Повторить обзор' },
  es: { chapters:{intro:'Bienvenida',annonces:'Anuncios',telegram:'Telegram',groupes:'Grupos',agenda:'Campañas',historique:'Historial',compte:'Mi cuenta'},previous:'Anterior',next:'Siguiente',done:'Terminar',skip:'Omitir',pause:'Pausar',resume:'Continuar',explore:'Probar por mi cuenta',step:'Paso',missing:'Esta opción aparece cuando hayas configurado lo necesario. Puedes continuar.',readOnly:'Visita guiada · sin publicaciones ni guardados automáticos',replay:'Repetir tutorial' },
  it: { chapters:{intro:'Benvenuto',annonces:'Annunci',telegram:'Telegram',groupes:'Gruppi',agenda:'Campagne',historique:'Cronologia',compte:'Account'},previous:'Indietro',next:'Avanti',done:'Fine',skip:'Salta',pause:'Pausa',resume:'Riprendi',explore:'Prova da solo',step:'Passaggio',missing:'Questo comando appare dopo la configurazione necessaria. Puoi continuare.',readOnly:'Visita guidata · nessuna pubblicazione o salvataggio automatico',replay:'Rivedi il tutorial' },
  de: { chapters:{intro:'Willkommen',annonces:'Anzeigen',telegram:'Telegram',groupes:'Gruppen',agenda:'Kampagnen',historique:'Verlauf',compte:'Konto'},previous:'Zurück',next:'Weiter',done:'Fertig',skip:'Überspringen',pause:'Pause',resume:'Fortsetzen',explore:'Selbst ausprobieren',step:'Schritt',missing:'Diese Funktion erscheint nach der nötigen Einrichtung. Du kannst fortfahren.',readOnly:'Führung · kein Senden oder automatisches Speichern',replay:'Tour erneut starten' },
  id: { chapters:{intro:'Selamat datang',annonces:'Pengumuman',telegram:'Telegram',groupes:'Grup',agenda:'Kampanye',historique:'Riwayat',compte:'Akun'},previous:'Kembali',next:'Lanjut',done:'Selesai',skip:'Lewati',pause:'Jeda',resume:'Lanjutkan',explore:'Coba sendiri',step:'Langkah',missing:'Kontrol ini muncul setelah prasyarat disiapkan. Anda bisa melanjutkan.',readOnly:'Tur panduan · tanpa kirim atau simpan otomatis',replay:'Ulangi panduan' },
  fil: { chapters:{intro:'Maligayang pagdating',annonces:'Mga anunsyo',telegram:'Telegram',groupes:'Mga grupo',agenda:'Mga kampanya',historique:'Kasaysayan',compte:'Account'},previous:'Bumalik',next:'Susunod',done:'Tapusin',skip:'Laktawan',pause:'I-pause',resume:'Ituloy',explore:'Subukan ko',step:'Hakbang',missing:'Lalabas ito kapag naayos na ang mga kailangan. Maaari kang magpatuloy.',readOnly:'Gabay lamang · walang ipinapadala o sine-save',replay:'Ulitin ang gabay' },
  tr: { chapters:{intro:'Hoş geldiniz',annonces:'İlanlar',telegram:'Telegram',groupes:'Gruplar',agenda:'Kampanyalar',historique:'Geçmiş',compte:'Hesap'},previous:'Geri',next:'İleri',done:'Bitir',skip:'Atla',pause:'Duraklat',resume:'Devam et',explore:'Kendim deneyeyim',step:'Adım',missing:'Bu kontrol gerekli ayarlardan sonra görünür. Tura devam edebilirsiniz.',readOnly:'Rehber tur · gönderim veya otomatik kayıt yok',replay:'Turu yeniden göster' },
  ur: { chapters:{intro:'خوش آمدید',annonces:'اعلانات',telegram:'ٹیلیگرام',groupes:'گروپس',agenda:'مہمات',historique:'تاریخچہ',compte:'اکاؤنٹ'},previous:'پچھلا',next:'اگلا',done:'مکمل',skip:'چھوڑیں',pause:'وقفہ',resume:'جاری رکھیں',explore:'خود آزمائیں',step:'مرحلہ',missing:'ضروری ترتیب مکمل ہونے پر یہ اختیار دکھائی دے گا۔ آپ آگے بڑھ سکتے ہیں۔',readOnly:'رہنمائی · کوئی پیغام نہیں بھیجا یا محفوظ کیا جاتا',replay:'دوبارہ رہنمائی' },
};

const EVENT = 'nashra:dashboard-tour:replay';
const REPLAY_PENDING = 'nashra:dashboard-tour:replay-pending';
const keyFor = (email?: string) => `nashra:dashboard-tour:complete:v4:${(email || 'local').trim().toLowerCase()}`;
const isRtl = (locale: Locale) => locale === 'ar' || locale === 'ur';

function findTarget(step: Step) {
  if (!step.selector) return null;
  try {
    const selectors = step.selector.split(',').map(part => part.trim());
    for (const selector of selectors) {
      for (const match of document.querySelectorAll<HTMLElement>(selector)) {
        const rect = match.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return match;
      }
    }
    return null;
  } catch { return null; }
}

export function DashboardTour({ userEmail, ready }: { userEmail?: string; ready: boolean }) {
  const { locale } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const text = LABELS[locale] ?? LABELS.en;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<{top: number; left: number; width: number; height: number} | null>(null);
  const [size, setSize] = useState({width: 1024, height: 768});
  const [targetMissing, setTargetMissing] = useState(false);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const autoChecked = useRef(false);
  const step = STEPS[index];
  const copy = (COPY[locale] ?? COPY.en)[index];

  const start = useCallback((resume = false) => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const saved = (() => { try { return localStorage.getItem(keyFor(userEmail)); } catch { return null; } })();
    const paused = saved?.startsWith('paused:') ? Number(saved.slice(7)) : NaN;
    setIndex(resume && Number.isInteger(paused) && paused >= 0 && paused < STEPS.length ? paused : 0);
    setOpen(true);
  }, [userEmail]);

  const close = useCallback((mode: 'done' | 'pause') => {
    try { localStorage.setItem(keyFor(userEmail), mode === 'done' ? 'done' : `paused:${index}`); }
    catch { /* Storage may be blocked; the UI still closes. */ }
    setOpen(false);
  }, [index, userEmail]);

  useEffect(() => {
    if (!ready || pathname !== '/dashboard' || autoChecked.current) return;
    autoChecked.current = true;
    try {
      if (sessionStorage.getItem(REPLAY_PENDING) === '1') {
        sessionStorage.removeItem(REPLAY_PENDING);
        start(true);
        return;
      }
      // This new version follows the redesigned interface.
      if (localStorage.getItem(keyFor(userEmail)) === null && localStorage.getItem(keyFor(userEmail).replace(':v4:', ':v3:')) === null) start();
    } catch { /* User can always relaunch the tutorial from the avatar. */ }
  }, [ready, pathname, userEmail, start]);

  useEffect(() => {
    const replay = () => {
      if (ready) start(true);
      else {
        try { sessionStorage.setItem(REPLAY_PENDING, '1'); } catch { /* ignore */ }
        router.push('/dashboard');
      }
    };
    window.addEventListener(EVENT, replay);
    return () => window.removeEventListener(EVENT, replay);
  }, [ready, router, start]);

  // Only navigation; never click, mount, fill or submit a real form.
  useEffect(() => {
    if (open && ready && pathname !== step.path) router.push(step.path);
  }, [open, ready, pathname, router, step.path]);

  useEffect(() => {
    if (!open || pathname !== step.path) { setSpotlight(null); return; }
    let frame = 0;
    let timeout = 0;
    let focusedStep = '';
    const measure = () => {
      setSize(prev => prev.width === window.innerWidth && prev.height === window.innerHeight ? prev : {width:window.innerWidth, height:window.innerHeight});
      const target = findTarget(step);
      if (target && focusedStep !== step.id) {
        focusedStep = step.id;
        target.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
      }
      const rect = target?.getBoundingClientRect();
      const visible = Boolean(rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth);
      setTargetMissing(prev => prev === (!visible && !!step.selector) ? prev : (!visible && !!step.selector));
      if (!visible || !rect) {
        setSpotlight(null);
      } else {
        const top = Math.max(8, rect.top - 5), left = Math.max(8, rect.left - 5);
        const candidate = {top, left, width: Math.max(0, Math.min(window.innerWidth - left - 8, rect.width + 10)), height: Math.max(0, Math.min(window.innerHeight - top - 8, rect.height + 10))};
        setSpotlight(prev => prev && Object.keys(candidate).every(k => Math.abs(prev[k as keyof typeof candidate] - candidate[k as keyof typeof candidate]) < 1) ? prev : candidate);
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const observer = new MutationObserver(schedule);
    observer.observe(document.querySelector('.main-column') || document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['class','hidden','open']});
    schedule();
    timeout = window.setTimeout(schedule, 360);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.clearTimeout(timeout); window.removeEventListener('resize', schedule); window.removeEventListener('scroll', schedule, true); };
  }, [open, index, pathname, step]);

  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); close('pause'); }
      if ((e.target as HTMLElement)?.tagName === 'SELECT') return;
      if (e.key === (isRtl(locale) ? 'ArrowLeft' : 'ArrowRight')) { e.preventDefault(); setIndex(i => Math.min(STEPS.length-1, i+1)); }
      if (e.key === (isRtl(locale) ? 'ArrowRight' : 'ArrowLeft')) { e.preventDefault(); setIndex(i => Math.max(0, i-1)); }
    }
    document.addEventListener('keydown', keyboard);
    return () => { document.body.style.overflow = before; document.removeEventListener('keydown', keyboard); };
  }, [open, close, locale]);

  useEffect(() => { if (open && ready && pathname === step.path) nextRef.current?.focus({preventScroll:true}); }, [open, ready, pathname, index, step.path]);
  useEffect(() => {
    if (open) return;
    previousFocus.current?.focus({preventScroll:true});
  }, [open]);

  if (!open || !ready) return null;

  const title = copy[0], description = copy[1];
  const noSpot = !spotlight || !step.selector || pathname !== step.path;
  const cardWidth = Math.min(420, size.width - 28);
  const mobile = size.width <= 760;
  const campaignDemo = ['campaign-ad','campaign-targets','campaign-time'].includes(step.id);
  const demoSteps = STEPS.filter(s => ['campaign-ad','campaign-targets','campaign-time'].includes(s.id));
  const cardHeight = campaignDemo ? (mobile ? 420 : 410) : (mobile ? 345 : 340);
  const top = noSpot ? Math.max(12, (size.height-cardHeight)/2) :
    mobile ? Math.max(12, size.height-cardHeight-12) :
      Math.min(Math.max(14, spotlight.top + spotlight.height/2 - cardHeight/2), Math.max(14,size.height-cardHeight-14));
  const left = noSpot || mobile ? (size.width-cardWidth)/2 :
    spotlight.left + spotlight.width + 22 + cardWidth < size.width-14 ? spotlight.left + spotlight.width+22 :
      spotlight.left - cardWidth-22 > 14 ? spotlight.left-cardWidth-22 : (size.width-cardWidth)/2;
  const sectionProgress = (index+1)/STEPS.length*100;
  return <div className="ntour2-root" dir={isRtl(locale) ? 'rtl' : 'ltr'}>
    <div className={`ntour2-curtain ${noSpot ? 'ntour2-curtain-full' : ''}`} aria-hidden="true" />
    {!noSpot && <div className="ntour2-spotlight" aria-hidden="true" style={{top:spotlight.top,left:spotlight.left,width:spotlight.width,height:spotlight.height}} />}
    <section className="ntour2-card" role="dialog" aria-modal="true" aria-labelledby="ntour2-title" aria-describedby="ntour2-desc" style={{top,left,width:cardWidth,maxHeight:Math.max(100,size.height-top-12)}}
      onKeyDown={(event: ReactKeyboardEvent<HTMLElement>) => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled)'));
        if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls[controls.length-1]?.focus(); }
        else if (!event.shiftKey && document.activeElement === controls[controls.length-1]) { event.preventDefault(); controls[0]?.focus(); }
      }}>
      <header className="ntour2-header"><strong className="ntour2-brand">nashra<span>.</span></strong><span className="ntour2-quiet">{text.readOnly}</span><button className="ntour2-x" onClick={() => close('pause')} aria-label={text.pause}><X size={17}/></button></header>
      <div className="ntour2-track"><div style={{width:`${sectionProgress}%`}} /></div>
      <div className="ntour2-row"><label className="ntour2-chapters"><span className="ntour2-sr-only">{text.step}</span><select value={step.chapter} onChange={(e: ReactChangeEvent<HTMLSelectElement>) => { const next = STEPS.findIndex(x => x.chapter===e.target.value); if (next>=0) setIndex(next); }} aria-label={text.step}>
        {CHAPTERS.map(c => <option key={c} value={c}>{text.chapters[c]}</option>)}
      </select><ChevronDown size={14}/></label><span className="ntour2-count">{text.step} {index+1} / {STEPS.length}</span></div>
      <h2 id="ntour2-title">{title}</h2>
      {campaignDemo && <ol aria-label={text.chapters.agenda} style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:6,listStyle:'none',padding:0,margin:'0 0 14px'}}>{demoSteps.map((item,i)=><li key={item.id} aria-current={step.id===item.id?'step':undefined} style={{padding:'8px 6px',fontSize:11,lineHeight:1.35,borderRadius:6,border:step.id===item.id?'1px solid #fff':'1px solid #4b4f56',color:step.id===item.id?'#fff':'#b6b9c1',background:step.id===item.id?'#34363d':'transparent',overflowWrap:'anywhere'}}>{(COPY[locale]??COPY.en)[STEPS.indexOf(item)][0]}</li>)}</ol>}
      <p id="ntour2-desc">{description}</p>
      {targetMissing && pathname === step.path && <div className="ntour2-note">{text.missing}</div>}
      {pathname !== step.path && <div className="ntour2-note">{text.chapters[step.chapter]}…</div>}
      <footer className="ntour2-actions"><div className="ntour2-secondary"><button onClick={() => close('done')}>{text.skip}</button><button onClick={() => close('pause')}><Pause size={13}/>{text.pause}</button></div>
        <div className="ntour2-primary"><button className="ntour2-back" disabled={index===0} onClick={() => setIndex(i => Math.max(0,i-1))}><ArrowLeft size={15}/><span>{text.previous}</span></button>
          <button className="ntour2-next" ref={nextRef} onClick={() => index===STEPS.length-1 ? close('done') : setIndex(i => i+1)}>{index===STEPS.length-1 ? <><Check size={15}/>{text.done}</> : <>{text.next}<ArrowRight size={15}/></>}</button></div></footer>
      <button className="ntour2-explore" onClick={() => { close('pause'); }}><Play size={13}/>{text.explore}</button>
    </section>
  </div>;
}

