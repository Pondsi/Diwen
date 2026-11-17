#!/usr/bin/env node
/**
 * build-blind-set-v2.mjs — 下一轮概念扩充的独立盲测集（27 语 × 20 句）
 *
 * 规则（盲测验收规范）：
 *  1. 盲测句只用于验收，绝不参与选词/建表；
 *  2. 主题覆盖 家庭/工作/购物/天气/旅行/健康/学习/社交，均为日常自然语；
 *  3. 不含专有名词，数字一律用文字（禁止阿拉伯数字）；
 *  4. 与 tmp/m8-samples/<lang>.json 的既有 50 句去重（仅作排除用，不读入训练）；
 *  5. 先用当前 matchSurfaces 测基线：内容词覆盖率 + 含语法覆盖率。
 *
 * 只读脚本：仅写 tmp/research-20261115/language-batch/blind-baseline.json。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSurfacePack, loadParticlePack, matchSurfaces } from '../../src/lexicon/surfaces.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SAMPLE_DIR = path.join(ROOT, 'tmp', 'm8-samples');
const OUT_PATH = path.join(ROOT, 'tmp', 'research-20261115', 'language-batch', 'blind-baseline.json');

/** 27 语盲测集：每语 20 句，主题顺序 家庭/工作/购物/天气/旅行/健康/学习/社交 */
const BLIND = {
  en: [
    'My sister called to ask about our mother\u2019s health.',
    'I finish work early on Friday afternoons.',
    'The shop on the corner sells fresh vegetables.',
    'It rained all night and the streets are still wet.',
    'We booked a small room near the sea for the holiday.',
    'My back hurts when I sit too long.',
    'He is studying in the library for an exam.',
    'We met some old friends at a party last night.',
    'My brother cooks dinner for the family on Sundays.',
    'Our manager wants the report before noon.',
    'She paid for the shoes with a card.',
    'The wind is strong and the sky looks grey.',
    'The bus to the airport leaves every half hour.',
    'The doctor told me to drink more water and rest.',
    'The children are learning to read and write.',
    'I forgot my friend\u2019s birthday again.',
    'My wife works from home three days a week.',
    'We need more milk, eggs and bread.',
    'It is too cold to walk without a coat.',
    'Our neighbours invited us for tea on Saturday.',
  ],
  de: [
    'Meine Schwester hat angerufen und nach der Gesundheit unserer Mutter gefragt.',
    'Am Freitagnachmittag bin ich früher mit der Arbeit fertig.',
    'Der Laden an der Ecke verkauft frisches Gemüse.',
    'Es hat die ganze Nacht geregnet, und die Straßen sind noch nass.',
    'Für den Urlaub haben wir ein kleines Zimmer am Meer gebucht.',
    'Mein Rücken tut weh, wenn ich zu lange sitze.',
    'Er lernt in der Bibliothek für eine Prüfung.',
    'Gestern Abend haben wir alte Freunde auf einer Feier getroffen.',
    'Mein Bruder kocht sonntags das Abendessen für die Familie.',
    'Unser Chef möchte den Bericht vor Mittag haben.',
    'Sie hat die Schuhe mit einer Karte bezahlt.',
    'Der Wind ist stark, und der Himmel sieht grau aus.',
    'Der Bus zum Flughafen fährt jede halbe Stunde.',
    'Der Arzt hat mir gesagt, ich soll mehr Wasser trinken und mich ausruhen.',
    'Die Kinder lernen lesen und schreiben.',
    'Ich habe schon wieder den Geburtstag meiner Freundin vergessen.',
    'Meine Frau arbeitet drei Tage pro Woche von zu Hause.',
    'Wir brauchen mehr Milch, Eier und Brot.',
    'Es ist zu kalt, um ohne Mantel spazieren zu gehen.',
    'Unsere Nachbarn haben uns am Samstag zum Tee eingeladen.',
  ],
  fr: [
    'Ma sœur a téléphoné pour demander des nouvelles de la santé de notre mère.',
    'Le vendredi après-midi, je finis le travail plus tôt.',
    'Le magasin du coin vend des légumes frais.',
    'Il a plu toute la nuit et les rues sont encore mouillées.',
    'Pour les vacances, nous avons réservé une petite chambre près de la mer.',
    'J\u2019ai mal au dos quand je reste assis trop longtemps.',
    'Il étudie à la bibliothèque pour un examen.',
    'Hier soir, nous avons retrouvé de vieux amis à une fête.',
    'Mon frère prépare le dîner pour la famille le dimanche.',
    'Notre directeur veut le rapport avant midi.',
    'Elle a payé les chaussures avec une carte.',
    'Le vent est fort et le ciel est gris.',
    'Le bus pour l\u2019aéroport part toutes les demi-heures.',
    'Le médecin m\u2019a dit de boire plus d\u2019eau et de me reposer.',
    'Les enfants apprennent à lire et à écrire.',
    'J\u2019ai encore oublié l\u2019anniversaire de mon amie.',
    'Ma femme travaille à la maison trois jours par semaine.',
    'Il nous faut encore du lait, des œufs et du pain.',
    'Il fait trop froid pour marcher sans manteau.',
    'Nos voisins nous ont invités à prendre le thé samedi.',
  ],
  es: [
    'Mi hermana llamó para preguntar por la salud de nuestra madre.',
    'Los viernes por la tarde termino el trabajo antes.',
    'La tienda de la esquina vende verduras frescas.',
    'Llovió toda la noche y las calles todavía están mojadas.',
    'Para las vacaciones reservamos una habitación pequeña cerca del mar.',
    'Me duele la espalda cuando estoy sentado demasiado tiempo.',
    'Está estudiando en la biblioteca para un examen.',
    'Anoche encontramos a unos viejos amigos en una fiesta.',
    'Mi hermano prepara la cena para la familia los domingos.',
    'Nuestro jefe quiere el informe antes del mediodía.',
    'Ella pagó los zapatos con una tarjeta.',
    'El viento es fuerte y el cielo se ve gris.',
    'El autobús al aeropuerto sale cada media hora.',
    'El médico me dijo que bebiera más agua y descansara.',
    'Los niños están aprendiendo a leer y a escribir.',
    'Otra vez olvidé el cumpleaños de mi amiga.',
    'Mi esposa trabaja desde casa tres días a la semana.',
    'Necesitamos más leche, huevos y pan.',
    'Hace demasiado frío para caminar sin abrigo.',
    'Nuestros vecinos nos invitaron a tomar el té el sábado.',
  ],
  it: [
    'Mia sorella ha chiamato per chiedere della salute di nostra madre.',
    'Il venerdì pomeriggio finisco prima il lavoro.',
    'Il negozio all\u2019angolo vende verdure fresche.',
    'Ha piovuto tutta la notte e le strade sono ancora bagnate.',
    'Per le vacanze abbiamo prenotato una camera piccola vicino al mare.',
    'Mi fa male la schiena quando sto seduto troppo a lungo.',
    'Sta studiando in biblioteca per un esame.',
    'Ieri sera abbiamo incontrato dei vecchi amici a una festa.',
    'Mio fratello prepara la cena per la famiglia la domenica.',
    'Il nostro capo vuole il rapporto prima di mezzogiorno.',
    'Ha pagato le scarpe con una carta.',
    'Il vento è forte e il cielo sembra grigio.',
    'L\u2019autobus per l\u2019aeroporto parte ogni mezz\u2019ora.',
    'Il medico mi ha detto di bere più acqua e di riposare.',
    'I bambini stanno imparando a leggere e a scrivere.',
    'Ho di nuovo dimenticato il compleanno della mia amica.',
    'Mia moglie lavora da casa tre giorni alla settimana.',
    'Ci servono più latte, uova e pane.',
    'Fa troppo freddo per camminare senza cappotto.',
    'I nostri vicini ci hanno invitato a prendere il tè sabato.',
  ],
  pt: [
    'A minha irmã ligou para perguntar sobre a saúde da nossa mãe.',
    'Na sexta-feira à tarde eu termino o trabalho mais cedo.',
    'A loja da esquina vende legumes frescos.',
    'Choveu a noite toda e as ruas ainda estão molhadas.',
    'Para as férias reservamos um quarto pequeno perto do mar.',
    'As minhas costas doem quando fico sentado muito tempo.',
    'Ele está estudando na biblioteca para um exame.',
    'Ontem à noite encontramos amigos antigos numa festa.',
    'O meu irmão prepara o jantar para a família aos domingos.',
    'O nosso chefe quer o relatório antes do meio-dia.',
    'Ela pagou os sapatos com um cartão.',
    'O vento está forte e o céu parece cinza.',
    'O ônibus para o aeroporto sai a cada meia hora.',
    'O médico disse para eu beber mais água e descansar.',
    'As crianças estão aprendendo a ler e a escrever.',
    'Esqueci outra vez o aniversário da minha amiga.',
    'A minha mulher trabalha em casa três dias por semana.',
    'Precisamos de mais leite, ovos e pão.',
    'Está frio demais para andar sem casaco.',
    'Os nossos vizinhos convidaram a gente para tomar chá no sábado.',
  ],
  nl: [
    'Mijn zus belde om naar de gezondheid van onze moeder te vragen.',
    'Op vrijdagmiddag ben ik eerder klaar met mijn werk.',
    'De winkel op de hoek verkoopt verse groenten.',
    'Het heeft de hele nacht geregend en de straten zijn nog nat.',
    'Voor de vakantie hebben we een kleine kamer bij de zee geboekt.',
    'Mijn rug doet pijn als ik te lang zit.',
    'Hij studeert in de bibliotheek voor een examen.',
    'Gisteravond hebben we oude vrienden op een feest ontmoet.',
    'Mijn broer kookt op zondag het avondeten voor de familie.',
    'Onze baas wil het verslag voor de middag hebben.',
    'Ze heeft de schoenen met een kaart betaald.',
    'De wind is sterk en de lucht ziet grijs.',
    'De bus naar het vliegveld vertrekt elk half uur.',
    'De dokter zei dat ik meer water moet drinken en moet rusten.',
    'De kinderen leren lezen en schrijven.',
    'Ik ben weer de verjaardag van mijn vriendin vergeten.',
    'Mijn vrouw werkt drie dagen per week thuis.',
    'We hebben meer melk, eieren en brood nodig.',
    'Het is te koud om zonder jas te wandelen.',
    'Onze buren hebben ons zaterdag voor thee uitgenodigd.',
  ],
  da: [
    'Min søster ringede for at spørge til vores mors helbred.',
    'Om fredagen går jeg tidligt fra arbejde.',
    'Butikken på hjørnet sælger friske grøntsager.',
    'Det regnede hele natten, og gaderne er stadig våde.',
    'Til ferien har vi booket et lille værelse tæt på havet.',
    'Jeg har ondt i ryggen, når jeg sidder for længe.',
    'Han læser til en eksamen på biblioteket.',
    'I går aftes mødte vi nogle gamle venner til en fest.',
    'Min bror laver aftensmad til familien om søndagen.',
    'Vores chef vil have rapporten inden middag.',
    'Hun betalte skoene med et kort.',
    'Det blæser kraftigt, og himlen ser grå ud.',
    'Bussen til lufthavnen kører hver halve time.',
    'Lægen sagde, at jeg skal drikke mere vand og hvile mig.',
    'Børnene lærer at læse og skrive.',
    'Jeg har igen glemt min venindes fødselsdag.',
    'Min kone arbejder hjemme tre dage om ugen.',
    'Vi mangler mere mælk, æg og brød.',
    'Det er for koldt at gå en tur uden jakke.',
    'Vores naboer inviterede os på te om lørdagen.',
  ],
  sv: [
    'Min syster ringde för att fråga om vår mammas hälsa.',
    'På fredagseftermiddagen slutar jag tidigare på jobbet.',
    'Butiken i hörnet säljer färska grönsaker.',
    'Det regnade hela natten och gatorna är fortfarande blöta.',
    'Till semestern har vi bokat ett litet rum nära havet.',
    'Jag har ont i ryggen när jag sitter för länge.',
    'Han läser inför en tentamen på biblioteket.',
    'I går kväll träffade vi några gamla vänner på en fest.',
    'Min bror lagar middag åt familjen på söndagarna.',
    'Vår chef vill ha rapporten före lunch.',
    'Hon betalade skorna med ett kort.',
    'Det blåser kraftigt och himlen ser grå ut.',
    'Bussen till flygplatsen går varje halvtimme.',
    'Läkaren sa att jag ska dricka mer vatten och vila.',
    'Barnen lär sig läsa och skriva.',
    'Jag har glömt min väns födelsedag igen.',
    'Min fru arbetar hemifrån tre dagar i veckan.',
    'Vi behöver mer mjölk, ägg och bröd.',
    'Det är för kallt att gå ut utan jacka.',
    'Våra grannar bjöd oss på te i lördags.',
  ],
  nb: [
    'Søsteren min ringte for å spørre om helsen til moren vår.',
    'På fredag ettermiddag går jeg tidlig fra jobben.',
    'Butikken på hjørnet selger ferske grønnsaker.',
    'Det regnet hele natten, og gatene er fortsatt våte.',
    'Til ferien har vi bestilt et lite rom nær havet.',
    'Jeg har vondt i ryggen når jeg sitter for lenge.',
    'Han leser til en eksamen på biblioteket.',
    'I går kveld møtte vi noen gamle venner i en fest.',
    'Broren min lager middag til familien på søndager.',
    'Sjefen vår vil ha rapporten før lunsj.',
    'Hun betalte skoene med et kort.',
    'Det blåser kraftig, og himmelen ser grå ut.',
    'Bussen til flyplassen går hver halvtime.',
    'Legen sa at jeg må drikke mer vann og hvile.',
    'Barna lærer å lese og skrive.',
    'Jeg har glemt bursdagen til venninnen min igjen.',
    'Kona mi jobber hjemmefra tre dager i uken.',
    'Vi trenger mer melk, egg og brød.',
    'Det er for kaldt å gå tur uten jakke.',
    'Naboene våre inviterte oss på te på lørdag.',
  ],
  cs: [
    'Moje sestra volala, aby se zeptala na zdraví naší matky.',
    'V pátek odpoledne končím v práci dřív.',
    'Obchod na rohu prodává čerstvou zeleninu.',
    'Celou noc pršelo a ulice jsou pořád mokré.',
    'Na dovolenou jsme si rezervovali malý pokoj blízko moře.',
    'Bolí mě záda, když dlouho sedím.',
    'Učí se v knihovně na zkoušku.',
    'Včera večer jsme na oslavě potkali staré přátele.',
    'Můj bratr v neděli vaří pro rodinu večeři.',
    'Náš šéf chce tu zprávu mít před polednem.',
    'Zaplatila ty boty kartou.',
    'Fouká silný vítr a obloha je šedá.',
    'Autobus na letiště jezdí každou půlhodinu.',
    'Doktor mi řekl, abych pil víc vody a odpočíval.',
    'Děti se učí číst a psát.',
    'Zase jsem zapomněl narozeniny své kamarádky.',
    'Moje žena pracuje z domova tři dny v týdnu.',
    'Potřebujeme víc mléka, vajec a chleba.',
    'Je moc zima na procházku bez kabátu.',
    'Sousedé nás v sobotu pozvali na čaj.',
  ],
  pl: [
    'Moja siostra zadzwoniła, żeby zapytać o zdrowie naszej matki.',
    'W piątkowe popołudnie kończę pracę wcześniej.',
    'Sklep na rogu sprzedaje świeże warzywa.',
    'Całą noc padało i ulice są wciąż mokre.',
    'Na wakacje zarezerwowaliśmy mały pokój blisko morza.',
    'Boli mnie plecy, kiedy długo siedzę.',
    'Uczy się w bibliotece do egzaminu.',
    'Wczoraj wieczorem spotkaliśmy starych przyjaciół na przyjęciu.',
    'Mój brat w niedzielę gotuje obiad dla rodziny.',
    'Nasz szef chce ten raport przed południem.',
    'Zapłaciła za buty kartą.',
    'Wieje silny wiatr, a niebo jest szare.',
    'Autobus na lotnisko jeździ co pół godziny.',
    'Lekarz powiedział mi, żebym pił więcej wody i odpoczywał.',
    'Dzieci uczą się czytać i pisać.',
    'Znowu zapomniałem o urodzinach mojej przyjaciółki.',
    'Moja żona pracuje z domu trzy dni w tygodniu.',
    'Potrzebujemy więcej mleka, jajek i chleba.',
    'Jest za zimno, żeby iść na spacer bez płaszcza.',
    'Sąsiedzi zaprosili nas w sobotę na herbatę.',
  ],
  hu: [
    'A nővérem felhívott, hogy megkérdezze, hogy van az anyukánk.',
    'Péntek délután hamarabb végzek a munkával.',
    'A sarki bolt friss zöldséget árul.',
    'Egész éjjel esett az eső, és az utcák még mindig vizesek.',
    'A nyaralásra lefoglaltunk egy kis szobát a tenger közelében.',
    'Fáj a hátam, ha túl sokáig ülök.',
    'A könyvtárban tanul egy vizsgára.',
    'Tegnap este régi barátokkal találkoztunk egy bulin.',
    'A bátyám vasárnap vacsorát főz a családnak.',
    'A főnökünk délelőtt akarja a jelentést.',
    'Kártyával fizetett a cipőért.',
    'Erős a szél, és szürkének látszik az ég.',
    'A repülőtérre menő busz félóránként indul.',
    'Az orvos azt mondta, hogy igyak több vizet és pihenjek.',
    'A gyerekek olvasni és írni tanulnak.',
    'Megint elfelejtettem a barátnőm születésnapját.',
    'A feleségem heti három napot otthonról dolgozik.',
    'Kell még tej, tojás és kenyér.',
    'Túl hideg van ahhoz, hogy kabát nélkül sétáljunk.',
    'A szomszédok szombaton teára hívtak minket.',
  ],
  ru: [
    'Моя сестра позвонила, чтобы спросить о здоровье нашей мамы.',
    'По пятницам я ухожу с работы раньше.',
    'Магазин на углу продаёт свежие овощи.',
    'Всю ночь шёл дождь, и улицы всё ещё мокрые.',
    'На отпуск мы забронировали маленькую комнату у моря.',
    'У меня болит спина, когда я долго сижу.',
    'Он готовится к экзамену в библиотеке.',
    'Вчера вечером мы встретили старых друзей на празднике.',
    'Мой брат готовит ужин для семьи по воскресеньям.',
    'Наш начальник хочет отчёт до полудня.',
    'Она заплатила за туфли картой.',
    'Дует сильный ветер, и небо серое.',
    'Автобус до аэропорта идёт каждые полчаса.',
    'Врач сказал мне пить больше воды и отдыхать.',
    'Дети учатся читать и писать.',
    'Я снова забыл про день рождения подруги.',
    'Моя жена работает из дома три дня в неделю.',
    'Нам нужно больше молока, яиц и хлеба.',
    'Слишком холодно, чтобы гулять без куртки.',
    'Соседи пригласили нас на чай в субботу.',
  ],
  uk: [
    'Моя сестра зателефонувала, щоб запитати про здоров\u2019я нашої мами.',
    'У п\u2019ятницю після обіду я закінчую роботу раніше.',
    'Крамниця на розі продає свіжі овочі.',
    'Цілу ніч ішов дощ, і вулиці досі мокрі.',
    'На відпустку ми забронювали маленьку кімнату біля моря.',
    'У мене болить спина, коли я довго сиджу.',
    'Він готується до іспиту в бібліотеці.',
    'Учора ввечері ми зустріли старих друзів на святі.',
    'Мій брат готує вечерю для родини щонеділі.',
    'Наш керівник хоче звіт до полудня.',
    'Вона заплатила за черевики карткою.',
    'Дме сильний вітер, і небо сіре.',
    'Автобус до аеропорту ходить щопівгодини.',
    'Лікар сказав мені пити більше води й відпочивати.',
    'Діти вчаться читати й писати.',
    'Я знову забув про день народження подруги.',
    'Моя дружина працює вдома три дні на тиждень.',
    'Нам потрібно більше молока, яєць і хліба.',
    'Надто холодно, щоб гуляти без куртки.',
    'Сусіди запросили нас на чай у суботу.',
  ],
  tr: [
    'Kız kardeşim annemizin sağlığını sormak için telefon etti.',
    'Cuma öğleden sonra işten erken çıkıyorum.',
    'Köşedeki dükkân taze sebze satıyor.',
    'Bütün gece yağmur yağdı ve sokaklar hâlâ ıslak.',
    'Tatil için denize yakın küçük bir oda ayarladık.',
    'Uzun süre oturunca sırtım ağrıyor.',
    'Kütüphanede bir sınava çalışıyor.',
    'Dün akşam bir partide eski dostlarla karşılaştık.',
    'Kardeşim pazar günleri aileye akşam yemeği pişiriyor.',
    'Müdürümüz raporu öğleden önce istiyor.',
    'Ayakkabıların parasını kartla ödedi.',
    'Rüzgâr çok kuvvetli ve gökyüzü gri görünüyor.',
    'Havaalanına giden otobüs her yarım saatte kalkıyor.',
    'Doktor bana daha çok su içip dinlenmemi söyledi.',
    'Çocuklar okumayı ve yazmayı öğreniyor.',
    'Arkadaşımın doğum gününü yine unuttum.',
    'Eşim haftada üç gün evden çalışıyor.',
    'Daha fazla süte, yumurtaya ve ekmeğe ihtiyacımız var.',
    'Montsuz yürüyemeyecek kadar soğuk.',
    'Komşularımız bizi cumartesi çaya davet etti.',
  ],
  ar: [
    'اتصلت أختي لتسأل عن صحة أمنا.',
    'أخرج من العمل مبكرًا يوم الجمعة بعد الظهر.',
    'المتجر عند الزاوية يبيع خضارًا طازجة.',
    'أمطرت الليل كله والطرق ما زالت مبللة.',
    'حجزنا غرفة صغيرة قريبة من البحر في العطلة.',
    'يؤلمني ظهري عندما أجلس وقتًا طويلًا.',
    'يدرس في المكتبة من أجل امتحان.',
    'التقينا أصدقاء قدامى في حفلة ليلة أمس.',
    'أخي يطبخ العشاء للعائلة يوم الأحد.',
    'مديرنا يريد التقرير قبل الظهر.',
    'دفعت ثمن الحذاء بالبطاقة.',
    'الريح قوية والسماء تبدو رمادية.',
    'الحافلة إلى المطار تنطلق كل نصف ساعة.',
    'قال لي الطبيب أن أشرب ماءً أكثر وأستريح.',
    'الأطفال يتعلمون القراءة والكتابة.',
    'نسيت عيد ميلاد صديقتي مرة أخرى.',
    'زوجتي تعمل من البيت ثلاثة أيام في الأسبوع.',
    'نحتاج إلى مزيد من الحليب والبيض والخبز.',
    'الجو بارد جدًا للمشي دون معطف.',
    'دعانا جيراننا إلى الشاي يوم السبت.',
  ],
  fa: [
    'خواهرم زنگ زد تا از سلامتی مادرمان بپرسد.',
    'جمعه بعدازظهر زودتر از سر کار برمی‌گردم.',
    'مغازه سر کوچه سبزی تازه می‌فروشد.',
    'تمام شب باران بارید و خیابان‌ها هنوز خیس است.',
    'برای تعطیلات یک اتاق کوچک نزدیک دریا رزرو کردیم.',
    'وقتی زیاد می‌نشینم کمرم درد می‌گیرد.',
    'در کتابخانه برای امتحان درس می‌خواند.',
    'دیشب در یک مهمانی دوستان قدیمی را دیدیم.',
    'برادرم یکشنبه‌ها برای خانواده شام می‌پزد.',
    'رئیس ما گزارش را قبل از ظهر می‌خواهد.',
    'پول کفش را با کارت پرداخت کرد.',
    'باد شدید است و آسمان خاکستری به نظر می‌رسد.',
    'اتوبوس فرودگاه هر نیم ساعت حرکت می‌کند.',
    'دکتر به من گفت آب بیشتری بنوشم و استراحت کنم.',
    'بچه‌ها خواندن و نوشتن یاد می‌گیرند.',
    'باز هم تولد دوستم را فراموش کردم.',
    'همسرم سه روز در هفته از خانه کار می‌کند.',
    'به شیر و تخم‌مرغ و نان بیشتری نیاز داریم.',
    'هوا برای قدم زدن بدون کاپشن خیلی سرد است.',
    'همسایه‌ها ما را شنبه به چای دعوت کردند.',
  ],
  hi: [
    'मेरी बहन ने हमारी माँ की सेहत पूछने के लिए फोन किया।',
    'शुक्रवार की दोपहर में मैं काम से जल्दी निकल जाता हूँ।',
    'नुक्कड़ की दुकान ताज़ी सब्ज़ियाँ बेचती है।',
    'पूरी रात बारिश हुई और सड़कें अब भी गीली हैं।',
    'छुट्टी के लिए हमने समुद्र के पास एक छोटा कमरा बुक किया।',
    'ज़्यादा देर बैठने पर मेरी कमर में दर्द होता है।',
    'वह पुस्तकालय में परीक्षा की तैयारी कर रहा है।',
    'कल रात हम एक पार्टी में पुराने दोस्तों से मिले।',
    'मेरा भाई रविवार को परिवार के लिए खाना बनाता है।',
    'हमारे मैनेजर को रिपोर्ट दोपहर से पहले चाहिए।',
    'उसने जूतों का भुगतान कार्ड से किया।',
    'हवा तेज़ है और आसमान धूसर दिख रहा है।',
    'हवाई अड्डे की बस हर आधे घंटे में जाती है।',
    'डॉक्टर ने मुझसे कहा कि ज़्यादा पानी पीऊँ और आराम करूँ।',
    'बच्चे पढ़ना और लिखना सीख रहे हैं।',
    'मैं फिर अपनी सहेली का जन्मदिन भूल गया।',
    'मेरी पत्नी हफ़्ते में तीन दिन घर से काम करती है।',
    'हमें और दूध, अंडे और रोटी चाहिए।',
    'बिना जैकेट के टहलने के लिए बहुत ठंड है।',
    'हमारे पड़ोसियों ने हमें शनिवार को चाय पर बुलाया।',
  ],
  id: [
    'Kakak saya menelepon untuk menanyakan kesehatan ibu kami.',
    'Pada Jumat sore saya pulang kerja lebih awal.',
    'Toko di sudut jalan menjual sayuran segar.',
    'Hujan turun sepanjang malam dan jalan masih basah.',
    'Untuk liburan kami memesan kamar kecil dekat pantai.',
    'Punggung saya sakit kalau duduk terlalu lama.',
    'Dia belajar di perpustakaan untuk ujian.',
    'Tadi malam kami bertemu teman lama di sebuah pesta.',
    'Adik saya memasak makan malam untuk keluarga pada hari Minggu.',
    'Atasan kami ingin laporan itu sebelum tengah hari.',
    'Dia membayar sepatu dengan kartu.',
    'Anginnya kencang dan langit terlihat kelabu.',
    'Bus ke bandara berangkat setiap setengah jam.',
    'Dokter menyuruh saya minum lebih banyak air dan beristirahat.',
    'Anak-anak sedang belajar membaca dan menulis.',
    'Saya lupa ulang tahun teman saya lagi.',
    'Istri saya bekerja dari rumah tiga hari seminggu.',
    'Kami perlu lebih banyak susu, telur, dan roti.',
    'Terlalu dingin untuk berjalan tanpa jaket.',
    'Tetangga kami mengundang kami minum teh pada hari Sabtu.',
  ],
  vi: [
    'Chị tôi gọi điện để hỏi thăm sức khỏe của mẹ chúng tôi.',
    'Chiều thứ sáu tôi tan làm sớm hơn.',
    'Cửa hàng ở góc phố bán rau tươi.',
    'Trời mưa cả đêm và đường vẫn còn ướt.',
    'Dịp nghỉ chúng tôi đã đặt một phòng nhỏ gần biển.',
    'Tôi bị đau lưng khi ngồi quá lâu.',
    'Cậu ấy đang học bài trong thư viện để thi.',
    'Tối qua chúng tôi gặp lại bạn cũ ở một bữa tiệc.',
    'Anh trai tôi nấu bữa tối cho gia đình vào chủ nhật.',
    'Sếp của chúng tôi muốn bản báo cáo trước buổi trưa.',
    'Cô ấy trả tiền giày bằng thẻ.',
    'Gió mạnh và trời trông xám xịt.',
    'Xe buýt ra sân bay chạy mỗi nửa giờ.',
    'Bác sĩ bảo tôi uống nhiều nước hơn và nghỉ ngơi.',
    'Bọn trẻ đang học đọc và viết.',
    'Tôi lại quên sinh nhật của bạn tôi.',
    'Vợ tôi làm việc ở nhà ba ngày mỗi tuần.',
    'Chúng tôi cần thêm sữa, trứng và bánh mì.',
    'Trời quá lạnh để đi dạo mà không mặc áo khoác.',
    'Hàng xóm mời chúng tôi uống trà vào thứ bảy.',
  ],
  th: [
    'พี่สาวของฉันโทรมาถามถึงสุขภาพของแม่เรา',
    'บ่ายวันศุกร์ฉันเลิกงานเร็วขึ้น',
    'ร้านตรงหัวมุมขายผักสด',
    'ฝนตกทั้งคืนและถนนยังเปียกอยู่',
    'ช่วงวันหยุดเราจองห้องเล็ก ๆ ใกล้ทะเลไว้แล้ว',
    'ฉันปวดหลังเมื่อนั่งนานเกินไป',
    'เขากำลังอ่านหนังสือสอบที่ห้องสมุด',
    'เมื่อคืนเราเจอเพื่อนเก่าที่งานเลี้ยง',
    'พี่ชายของฉันทำอาหารเย็นให้ครอบครัวทุกวันอาทิตย์',
    'หัวหน้าของเราต้องการรายงานก่อนเที่ยง',
    'เธอจ่ายเงินค่ารองเท้าด้วยบัตร',
    'ลมแรงและท้องฟ้าดูสีเทา',
    'รถเมล์ไปสนามบินออกทุกครึ่งชั่วโมง',
    'หมอบอกให้ฉันดื่มน้ำมากขึ้นและพักผ่อน',
    'เด็ก ๆ กำลังเรียนอ่านและเขียน',
    'ฉันลืมวันเกิดเพื่อนอีกแล้ว',
    'ภรรยาของฉันทำงานที่บ้านสัปดาห์ละสามวัน',
    'เราต้องการนม ไข่ และขนมปังเพิ่ม',
    'อากาศหนาวเกินไปที่จะเดินเล่นโดยไม่ใส่เสื้อคลุม',
    'เพื่อนบ้านชวนเราไปดื่มชาเมื่อวันเสาร์',
  ],
  ja: [
    '姉が母の体調を尋ねるために電話をかけてきた。',
    '金曜日の午後は仕事が早く終わる。',
    '角の店では新鮮な野菜を売っている。',
    '一晩中雨が降って、道はまだ濡れている。',
    '休みに海の近くの小さな部屋を予約した。',
    '長く座っていると腰が痛くなる。',
    '彼は図書館で試験の勉強をしている。',
    '昨夜、私たちはパーティーで昔の友達に会った。',
    '兄は日曜日に家族の夕食を作る。',
    '上司は昼前に報告書がほしいと言っている。',
    '彼女は靴をカードで払った。',
    '風が強くて、空は灰色に見える。',
    '空港行きのバスは三十分おきに出る。',
    '医者はもっと水を飲んで休むように言った。',
    '子どもたちは読み書きを習っている。',
    'また友達の誕生日を忘れてしまった。',
    '妻は週に三日、家で仕事をしている。',
    '牛乳と卵とパンがもっと必要だ。',
    '上着なしで歩くには寒すぎる。',
    '近所の人が土曜日にお茶に招待してくれた。',
  ],
  ko: [
    '언니가 어머니의 건강을 물어보려고 전화했다.',
    '금요일 오후에는 일이 일찍 끝난다.',
    '모퉁이 가게에서는 신선한 채소를 판다.',
    '밤새 비가 내려서 길이 아직 젖어 있다.',
    '휴가 때 바다 근처의 작은 방을 예약했다.',
    '오래 앉아 있으면 허리가 아프다.',
    '그는 도서관에서 시험 공부를 하고 있다.',
    '어젯밤 우리는 파티에서 옛 친구를 만났다.',
    '형은 일요일마다 가족을 위해 저녁을 만든다.',
    '상사가 정오 전에 보고서를 원한다.',
    '그녀는 신발 값을 카드로 냈다.',
    '바람이 세고 하늘이 회색으로 보인다.',
    '공항 가는 버스는 삼십 분마다 출발한다.',
    '의사가 물을 더 마시고 쉬라고 했다.',
    '아이들이 읽기와 쓰기를 배우고 있다.',
    '또 친구 생일을 잊어버렸다.',
    '아내는 일주일에 사흘 집에서 일한다.',
    '우유와 달걀과 빵이 더 필요하다.',
    '겉옷 없이 걷기에는 너무 춥다.',
    '이웃 사람들이 토요일에 차를 마시자고 초대했다.',
  ],
  zh: [
    '我姐姐打电话来问我们妈妈的身体怎么样。',
    '星期五下午我下班比较早。',
    '街角那家店卖新鲜的蔬菜。',
    '下了一整夜的雨，路上还是湿的。',
    '假期我们订了一间靠海的小房间。',
    '坐得太久我的腰就疼。',
    '他在图书馆复习考试。',
    '昨天晚上我们在聚会上遇到了老朋友。',
    '我哥哥每个星期天给家里人做晚饭。',
    '我们经理要在中午之前拿到报告。',
    '她用卡付了那双鞋的钱。',
    '风很大，天看起来很灰。',
    '去机场的公交车每半小时一班。',
    '医生让我多喝水，好好休息。',
    '孩子们正在学读书和写字。',
    '我又忘了朋友的生日。',
    '我妻子每星期有三天在家工作。',
    '我们还需要更多的牛奶、鸡蛋和面包。',
    '天气太冷了，不穿外套没法走路。',
    '邻居请我们星期六去喝茶。',
  ],
  'zh-TW': [
    '我姊姊打電話來問我們媽媽的身體怎麼樣。',
    '星期五下午我下班比較早。',
    '街角那家店賣新鮮的蔬菜。',
    '下了一整夜的雨，路上還是濕的。',
    '假期我們訂了一間靠海的小房間。',
    '坐太久我的腰就痛。',
    '他在圖書館複習考試。',
    '昨天晚上我們在聚會上遇到老朋友。',
    '我哥哥每個星期天給家裡人做晚飯。',
    '我們經理要在中午之前拿到報告。',
    '她用卡付了那雙鞋的錢。',
    '風很大，天看起來很灰。',
    '去機場的公車每半小時一班。',
    '醫生要我多喝水，好好休息。',
    '孩子們正在學讀書和寫字。',
    '我又忘了朋友的生日。',
    '我太太每星期有三天在家工作。',
    '我們還需要更多的牛奶、雞蛋和麵包。',
    '天氣太冷了，不穿外套沒辦法走路。',
    '鄰居請我們星期六去喝茶。',
  ],
  eo: [
    'Mia fratino telefonis por demandi pri la sano de nia patrino.',
    'Vendrede posttagmeze mi finas la laboron pli frue.',
    'La butiko ĉe la angulo vendas freŝajn legomojn.',
    'Pluvis la tutan nokton kaj la stratoj ankoraŭ estas malsekaj.',
    'Por la ferioj ni rezervis malgrandan ĉambron apud la maro.',
    'Mia dorso doloras, kiam mi sidas tro longe.',
    'Li studas en la biblioteko por ekzameno.',
    'Hieraŭ vespere ni renkontis malnovajn amikojn ĉe festo.',
    'Mia frato kuiras vespermanĝon por la familio dimanĉe.',
    'Nia estro volas la raporton antaŭ tagmezo.',
    'Ŝi pagis la ŝuojn per karto.',
    'La vento estas forta kaj la ĉielo aspektas griza.',
    'La aŭtobuso al la flughaveno forveturas ĉiun duonhoron.',
    'La kuracisto diris al mi trinki pli da akvo kaj ripozi.',
    'La infanoj lernas legi kaj skribi.',
    'Mi denove forgesis la naskiĝtagon de mia amikino.',
    'Mia edzino laboras hejme tri tagojn semajne.',
    'Ni bezonas pli da lakto, ovoj kaj pano.',
    'Estas tro malvarme por promeni sen jako.',
    'Niaj najbaroj invitis nin al teo sabate.',
  ],
};

const LANGS = Object.keys(BLIND);
const EXPECTED = 20;
const TOPICS = ['family', 'work', 'shopping', 'weather', 'travel', 'health', 'study', 'social'];

/** 去重归一：小写、去标点/空白/变音符号差异不做扩展（保持保守），合并连续空格 */
function normKey(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function readSamples(lang) {
  const p = path.join(SAMPLE_DIR, `${lang}.json`);
  if (!fs.existsSync(p)) return [];
  try {
    const v = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const report = {
  spec: {
    name: 'blind-set-v2',
    purpose: 'next-round concept expansion acceptance; sentences never used for word selection',
    langs: LANGS.length,
    sentencesPerLang: EXPECTED,
    themes: TOPICS,
    constraints: ['no proper nouns', 'numbers spelled in words (no Arabic digits)', 'deduped against tmp/m8-samples'],
    metric: {
      contentCoverage: 'matchedChars / contentChars via matchSurfaces',
      understoodCoverage: '(matchedChars + particleChars) / contentChars, i.e. including grammar particles',
    },
  },
  languages: {},
  summary: {},
};

const problems = [];
const perLangContent = [];
const perLangUnderstood = [];

for (const lang of LANGS) {
  const raw = BLIND[lang] || [];
  const existing = readSamples(lang);
  const existingKeys = new Set(existing.map(normKey));
  const seen = new Set();
  const kept = [];
  const droppedDupSample = [];
  const droppedDupSelf = [];

  for (const s of raw) {
    const k = normKey(s);
    if (spokenCheck(s, lang)) problems.push(`${lang}: contains Arabic digit -> ${s}`);
    if (seen.has(k)) { droppedDupSelf.push(s); continue; }
    if (existingKeys.has(k)) { droppedDupSample.push(s); continue; }
    seen.add(k);
    kept.push(s);
  }

  if (kept.length !== EXPECTED) problems.push(`${lang}: expected ${EXPECTED} unique sentences, got ${kept.length}`);

  let contentChars = 0, matchedChars = 0, particleChars = 0, understoodChars = 0;
  let pack = null, particles = null;
  try {
    pack = loadSurfacePack(lang);
    particles = loadParticlePack(lang);
  } catch (e) {
    problems.push(`${lang}: pack load failed -> ${e && e.message}`);
  }
  const perSentence = [];
  if (pack) {
    for (const s of kept) {
      const m = matchSurfaces(s, lang, { pack, particles });
      contentChars += m.contentChars;
      matchedChars += m.matchedChars;
      particleChars += m.particleChars;
      understoodChars += m.understoodChars ?? (m.matchedChars + m.particleChars);
      perSentence.push({
        text: s,
        contentChars: m.contentChars,
        matchedChars: m.matchedChars,
        particleChars: m.particleChars,
        contentCoverage: round4(m.contentChars ? m.matchedChars / m.contentChars : 0),
        understoodCoverage: round4(m.contentChars ? (m.understoodChars ?? m.matchedChars + m.particleChars) / m.contentChars : 0),
      });
    }
  }

  const contentCoverage = contentChars ? matchedChars / contentChars : 0;
  const understoodCoverage = contentChars ? understoodChars / contentChars : 0;
  perLangContent.push(contentCoverage);
  perLangUnderstood.push(understoodCoverage);

  report.languages[lang] = {
    sentences: kept,
    count: kept.length,
    exclusiveOfSamples: existing.length,
    droppedAsSampleDuplicate: droppedDupSample,
    droppedAsInternalDuplicate: droppedDupSelf,
    baseline: {
      contentChars,
      matchedChars,
      particleChars,
      understoodChars,
      contentCoverage: round4(contentCoverage),
      understoodCoverage: round4(understoodCoverage),
      contentCoveragePct: round2(contentCoverage * 100),
      understoodCoveragePct: round2(understoodCoverage * 100),
      perSentence,
    },
  };
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
report.summary = {
  languages: LANGS.length,
  totalSentences: LANGS.reduce((n, l) => n + (report.languages[l].count || 0), 0),
  meanContentCoverage: round4(avg(perLangContent)),
  meanUnderstoodCoverage: round4(avg(perLangUnderstood)),
  meanContentCoveragePct: round2(avg(perLangContent) * 100),
  meanUnderstoodCoveragePct: round2(avg(perLangUnderstood) * 100),
  minContent: minEntry(perLangContent),
  maxContent: maxEntry(perLangContent),
  minUnderstood: minEntry(perLangUnderstood),
  maxUnderstood: maxEntry(perLangUnderstood),
};
report.validation = { ok: problems.length === 0, problems };

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

console.log(`blind-set-v2: ${LANGS.length} langs, ${report.summary.totalSentences} sentences`);
console.log(`mean content coverage    = ${report.summary.meanContentCoveragePct}%`);
console.log(`mean understood coverage = ${report.summary.meanUnderstoodCoveragePct}%`);
console.log(`validation: ${problems.length ? 'FAIL' : 'OK'}${problems.length ? ' -> ' + problems.slice(0, 5).join(' | ') : ''}`);
console.log(`written: ${path.relative(ROOT, OUT_PATH)}`);

function spokenCheck(s, lang) {
  if (/\d/.test(s)) return true;
  const letters = (s.match(/\p{L}/gu) || []).length;
  if (letters < 8) problems.push(`${lang}: suspiciously short -> ${s}`);
  return false;
}

function round4(x) { return Math.round(x * 10000) / 10000; }
function round2(x) { return Math.round(x * 100) / 100; }
function minEntry(arr) { return arr.length ? round4(Math.min(...arr)) : 0; }
function maxEntry(arr) { return arr.length ? round4(Math.max(...arr)) : 0; }
