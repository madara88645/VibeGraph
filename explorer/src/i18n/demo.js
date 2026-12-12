// Short, hand-written lessons for the bundled Daily Planner. Nothing from an
// uploaded project should ever be looked up in this table.
const lessons = {
  handle_request: [
    'Plan isteği nereden giriyor?',
    'Gelen sözlükten kullanıcı adını alır ve günlük planı ister.',
    '`payload.get("user_id", "demo-user")` eksik alanı tamamlar. `build_daily_plan` sonucunu değiştirmeden döndürür.',
    'Alan varsa ve değeri `None` ise varsayılan devreye girmez. Boş sözlüğü, eksik alanı ve geçersiz türü ayrı ayrı dene.',
    'Bir resepsiyon görevlisi gibi, istek üzerindeki adı okuyup işi planlamaya aktarır.',
  ],
  build_daily_plan: [
    'Günlük plan nasıl hazırlanıyor?',
    'Oturumları ve konu ağırlıklarını birleştirerek kullanıcıya bir plan döndürür.',
    '`DemoRepository.load_sessions` üç örnek oturum sağlar. `LearningPlanner.build_plan` adımları üretir. Dönüş değeri `user_id` ve `steps` alanlarını içerir.',
    'Ağırlıklar fonksiyonun içinde sabit. Testte farklı dağılımlar denemek için bu bağımlılığı parametre olarak almayı düşün.',
    'Bir koordinatör gibi, kayıtları ve öncelik listesini planlamacıya teslim eder.',
  ],
  DemoRepository: [
    'Kayıtlar bir veritabanından mı geliyor?',
    'Örnekte sabit oturumları sağlayan sınıftır.',
    '`load_sessions` gerçek bir veritabanı olmadan yeni bir liste döndürür. Kullanıcı adı yalnızca günlüğe yazılır.',
    'İki farklı kullanıcıyla sonuçları karşılaştır. İçerik aynı kalırken sözlükler her çağrıda yeniden oluşturulur.',
    'Bir eğitimde herkesin aynı örneği çözmesi için hazırlanan çalışma kâğıtları gibidir.',
  ],
  'DemoRepository.load_sessions': [
    'Farklı kullanıcılar için oturumlar değişiyor mu?',
    'Her çağrıda 30, 18 ve 42 dakikalık üç kayıt üretir.',
    'İlk ve son kayıt tamamlanmış. Ortalama 30 dakika, tamamlanma oranı yuvarlandığında 0,67 olur.',
    'Kullanıcı adını yazdırmak gözlemlenebilir bir yan etkidir. Gerçek hesap bilgilerini günlüklerde tutmadan önce maskeleme ihtiyacını kontrol et.',
    'Her denemede aynı üç satırı veren bir örnek veri kartı gibidir.',
  ],
  LearningPlanner: [
    'Planlamacının sorumluluğu nedir?',
    'Konuların önemini saklar ve çalışma oturumlarından bir plan çıkarır.',
    'Kurucu ağırlıkları tutar. `build_plan` ilerlemeyi özetler, riski hesaplar ve ilk üç konu için adım üretir.',
    'Sınıf ağırlık sözlüğünü kopyalamaz. Dışarıdaki bir değişikliğin ikinci planı etkileyip etkilemediğini test et.',
    'Öncelik listesini alıp her ders gününde kullanan bir öğretmen gibidir.',
  ],
  'LearningPlanner.__init__': [
    'Konu ağırlıkları ne zaman kaydediliyor?',
    'Planlamacı oluşturulurken `topic_weights` alanına yazılır.',
    'Kurucu burada yalnızca alınan sözlüğü saklar. Sıralamayı `rank_topics` yapar.',
    'Girdi sözlüğünün kimliği korunur. Değişmez bir başlangıç ayarı gerekiyorsa yüzeysel kopya yeterli mi diye değerlendir.',
    'Ders başlamadan önce masaya bırakılan bir konu listesi gibidir.',
  ],
  'LearningPlanner.build_plan': [
    'Neden en fazla üç adım çıkıyor?',
    'İlerlemeyi hesaplar ve en önemli üç konuyu çalışma adımlarına dönüştürür.',
    'Önce `summarize_progress` ve `detect_risk` çalışır. `rank_topics` ile sıralanan konuların `[:3]` dilimi, 1’den başlayarak `create_step` işlevine gider.',
    'Risk plan başına bir defa hesaplanır. Bütün adımlar aynı süreyi alır. Sıfır, iki ve dört konu için sıra ve adım sayısını doğrula.',
    'Bir ders planı hazırlarken öncelikli üç konuyu seçip aynı süreyi ayırmak gibidir.',
  ],
  summarize_progress: [
    'Oturumlar nasıl bir özete dönüşüyor?',
    'Ortalama çalışma süresi ile tamamlanan oturumların oranını bulur.',
    'Örnek için `(30 + 18 + 42) / 3 = 30` ve `2 / 3 ≈ 0.67`. Liste boşsa iki alan da sıfır olur.',
    'Oran karardan önce iki basamağa yuvarlanır. Bu nedenle 0,5 sınırına yakın bazı değerler aynı risk sınıfına düşebilir.',
    'Bir karne gibi, birçok çalışma kaydını iki anlaşılır ölçüye indirger.',
  ],
  detect_risk: [
    'Uzun odak süresi hangi koşulda seçiliyor?',
    'Tamamlama oranına ve ortalama süreye göre üç durumdan birini seçer.',
    'Oran 0,5’in altındaysa `needs_support` döner. Aksi halde 20 dakikanın altı `needs_focus_time`, kalanı `on_track` olur.',
    'Koşulların sırası önemlidir. İki değer de düşükse ilk koşul kazanır. Tam 0,5 ve 20 değerlerini sınır testi olarak ekle.',
    'Önce katılımı, sonra süreyi soran iki aşamalı bir kontrol listesi gibidir.',
  ],
  rank_topics: [
    'Konuların sırası nasıl belirleniyor?',
    'Ağırlığı en yüksek olan konuyu başa alır.',
    '`sorted` sözlüğün konu ve puan çiftlerini puana göre azalan sıraya dizer. Sonuçta yalnızca konu adları kalır.',
    'Sıralama kararlıdır. Puanlar eşitken ekleme sırası korunur. Üç konuyla sınırlama çağıran fonksiyondadır.',
    'Daha yüksek puanlı konuların önce göründüğü bir sıralama tablosu gibidir.',
  ],
  create_step: [
    'Bir adım neden bazen 35 dakika sürüyor?',
    'Konu, sıra, süre ve risk bilgisinden tek bir çalışma adımı oluşturur.',
    'Yalnızca `needs_focus_time` durumunda süre 35 dakikadır. `on_track` ve `needs_support` dahil diğer değerlerde süre 25 dakikadır.',
    '`test_focus_duration` iki yolu doğrular. `needs_support` ve tanınmayan bir etiket için de beklenen davranışı sınayabilirsin.',
    'Bir ders kartına konu ve sıra yazıp odak gerektiğinde süreye 10 dakika eklemek gibidir.',
  ],
  test_focus_duration: [
    'Eski sürümde hangi kontrol başarısız olur?',
    'Odak ihtiyacında 35, normal koşulda 25 dakika döndüğünü denetler.',
    '`create_step` iki kez çağrılır. Önceki sürüm her zaman 25 dakika döndürdüğü için ilk doğrulama başarısız olur.',
    'Bu test süre kuralını doğrudan sınar. Plan boyunca riskin doğru taşındığını doğrulamak için `build_plan` üzerinden de bir test ekle.',
    'İki süre ayarını sırayla deneyen bir kronometre kontrolü gibidir.',
  ],
  ThemeController: [
    'Tema ayarı nerede tutuluyor?',
    'Her örneğin kendi görünüm modu bulunur.',
    '`mode` ilk olarak `focus` değerini alır. `setMode` bu alanı değiştirir.',
    'Durum tarayıcı depolamasına yazılmaz. Yeni bir nesne oluşturmak önceki ayarı taşımaz.',
    'Ayarı her cihazda ayrı duran bir anahtar gibidir.',
  ],
  'ThemeController.setMode': [
    'Mod değişince arayüz de çiziliyor mu?',
    'Yeni modu saklar ve aynı değeri döndürür.',
    '`this.mode` güncellenir. Burada arayüzü yeniden çizen bir işlem yoktur.',
    'Parametrenin türü `string`. Geçerli değerler sınırlıysa bunu birleşim türü veya çalışma zamanı kontrolüyle belirtmek gerekir.',
    'Bir ayar defterindeki tek satırı değiştirmek gibidir.',
  ],
  formatMinutes: [
    'Sayısal süre metne nasıl çevriliyor?',
    'Dakika sayısının sonuna `min` ekler.',
    'Örneğin `formatMinutes(35)` değeri `35 min` metnidir. `renderPlan` her adımda bunu kullanır.',
    'Süre hesaplaması Python tarafındadır. Birimi çevirmek için görünümdeki bu biçimlendiriciyi değiştirmen yeterli.',
    'Bir sayı etiketine ölçü birimi ekleyen damga gibidir.',
  ],
  renderPlan: [
    'Plan ekranda nasıl görünecek?',
    'Her adımı okunabilir bir satıra dönüştürür.',
    '`steps.map` her adım için sıra, konu ve `formatMinutes` sonucunu birleştirir. Bir metin dizisi döner.',
    'Fonksiyon DOM’a yazmaz. Boş bir liste boş sonuç verir. `steps` eksikse çağıran kod önce bu durumu ele almalı.',
    'Ders kartlarını tek tek okuyup bir programa yazmak gibidir.',
  ],
  DemoClient: [
    'İstemci neyi saklıyor?',
    'Plan talebinin hangi adrese gönderileceğini tutar.',
    'Kurucuda adres alınır. `fetchPlan` bu adrese kullanıcı kimliğiyle bir POST isteği gönderir.',
    'Grafikte ağ çağrısı ve Python işlevi arasında varsayılan bir bağ yoktur. HTTP yönlendirmesini ayrıca doğrula.',
    'Adres defterindeki bir kaydı kullanarak istek gönderen bir kurye gibidir.',
  ],
  'DemoClient.constructor': [
    'Nesne oluşturulunca ağ isteği başlıyor mu?',
    'Kurucu yalnızca sunucu adresini kaydeder.',
    '`this.endpoint` alanı daha sonra `fetchPlan` tarafından okunur.',
    'Adresi kurucudan almak testte sahte bir sunucu kullanmayı kolaylaştırır. Geçerlilik kontrolü burada yapılmıyor.',
    'Göndermeden önce zarfın üzerine adres yazmak gibidir.',
  ],
  'DemoClient.fetchPlan': [
    'Sunucudan gelen yanıt nasıl okunuyor?',
    'Kullanıcı kimliğini sunucuya yollar ve yanıtı JSON olarak okur.',
    '`fetch` ile POST yapılır. Gövdede `user_id` bulunur. `response.json()` sonucunu döndürür.',
    'Bu örnekte HTTP durumu incelenmez. Başarısız bir yanıt da JSON içerebilir. İstemciyi genişletirken hata ve zaman aşımını kapsa.',
    'Bir formu gönderip gelen zarfın içindeki yanıtı okumak gibidir.',
  ],
  bootDashboard: [
    'Tarayıcı tarafında akış nereden başlıyor?',
    'Temayı ayarlar, planı ister ve biçimlendirilmiş adımları konsola yazar.',
    '`ThemeController.setMode` ve `DemoClient.fetchPlan` çağrılır. Plan geldikten sonra `renderPlan` metni hazırlar.',
    'Bu, çözümlenecek örnek koddur. HTTP uç noktası örnekte tanımlı değildir. İstek başarısız olursa konsola yazma adımına ulaşılmaz.',
    'Bir sunumdan önce ışığı ayarlayıp ardından notları açmak gibidir.',
  ],
};

const references = {
  'module:analytics': 'Oturumları özetleyen ve riski belirleyen Python modülüdür.',
  'module:api': 'İstek girişi, örnek veri deposu ve plan oluşturma burada bulunur.',
  'module:planner': 'Konuları sıralayıp çalışma adımlarını üreten Python modülüdür.',
  'module:test_planner': 'Odak süresi kuralının regresyon testini barındırır.',
  'module:ui': 'Görünümü ve plan satırlarını hazırlayan TypeScript modülüdür.',
  'module:web': 'Örnek ağ istemcisi ve başlangıç işlevini barındıran JavaScript modülüdür.',
  'builtin:round': 'Özet oranını iki, ortalama süreyi bir ondalık basamağa yuvarlar.',
  'builtin:len': 'Tamamlanan oturum sayısını ve toplam oturum sayısını verir.',
  'builtin:print': 'Örnek depo bir kayıt okuduğunda konsola bilgi yazar.',
  'builtin:enumerate': 'Konu adlarıyla beraber sıfırdan başlayan sıra numaraları üretir.',
  'builtin:sorted': 'Konu ve puan çiftlerini puana göre sıralar.',
  'builtin:fetch': 'Planı almak üzere tarayıcıdan bir ağ isteği başlatır.',
  'external:statistics.mean': 'Python standart kitaplığından gelen aritmetik ortalama fonksiyonudur.',
  'external:console.log': 'Hazırlanan planı geliştirici konsoluna yazar.',
  'unresolved:get': 'İstek sözlüğündeki kullanıcı kimliğini okur. Tanım bu projede yoktur.',
  'unresolved:items': 'Konu ve ağırlık çiftlerini sağlar. Alıcı türü statik olarak kesinleştirilemedi.',
  'unresolved:map': 'Adımları biçimlendirilmiş satırlara dönüştürür. Tanım proje içinde bulunamadı.',
  'unresolved:stringify': 'İstek gövdesini JSON metnine dönüştürür. Tanım proje içinde bulunamadı.',
  'unresolved:json': 'HTTP yanıtını JSON olarak okur. Tanım proje içinde bulunamadı.',
};

export function turkishLesson(nodeId, level) {
  const lesson = lessons[nodeId];
  const name = references[nodeId];
  if (!lesson && !name) return null;
  const [, summary, how, review, analogy] = lesson || [
    '',
    name,
    'Çağrı konumunu görmek için inceleme panelini aç.',
    'Kesin yürütme sırasını kaynak koddan doğrula.',
    name,
  ];
  const sections = [summary];
  if (level !== 'beginner') sections.push('### Nasıl çalışır?', how);
  if (level === 'advanced') sections.push('### Nelere dikkat etmeli?', review);
  return {
    analogy,
    technical: sections.join('\n\n'),
    key_takeaway:
      level === 'beginner'
        ? how
        : level === 'advanced'
          ? 'Bu adımı kaynakta doğrula ve bir sınır durumu dene.'
          : review,
  };
}

export function turkishQuestions(nodeId) {
  const lesson = lessons[nodeId];
  if (!lesson) return [];
  const [question, summary, how, review] = lesson;
  return [{ nodeId, question, answer: [summary, how, review].join('\n\n') }];
}
