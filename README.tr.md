<p align="center"><img src="explorer/public/vibegraph-mark.svg" width="54" alt=""></p>

<h1 align="center">VibeGraph</h1>

<p align="center"><strong>Bir değişikliğin kodda nerelere dokunduğunu gör.</strong><br>
Çağrıları dosyalar arasında izle, kontrol edeceğin testleri bul ve kodlama ajanına gerekli bağlamı hazırla.</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="docs/screenshots/vibegraph-demo.tr.mp4">53 saniyelik Türkçe tur</a> ·
  <a href="https://vibegraph.vercel.app/?lab=1&amp;lang=tr">Agent Lab</a> ·
  <a href="tests/MANUAL_TEST_CHECKLIST.md">Deneme listesi</a> ·
  <a href="docs/agents.md">Ajan kılavuzu</a>
</p>

[![VibeGraph’ta bir değişiklik, dört çağıran ve bir test adayı](docs/screenshots/08-karsilastirma.png)](docs/screenshots/vibegraph-demo.tr.mp4)

VibeGraph bir projeyi çalıştırmadan **Python, JavaScript, TypeScript, JSX ve TSX** dosyalarını inceler. Kod tabanına uzun bir aradan sonra döndüğünde bir isteğin nereden başladığını ve bir işlevi değiştirirsen hangi testlere bakabileceğini gösterir. Harita, karşılaştırma ve ajan notları için ücretli bir üyelik veya API anahtarı gerekmez.

## Projen yoksa buradan başla

Docker ve Compose 2.24 veya üzeri kuruluysa VibeGraph klasöründe tek komut yeterli.

```sh
docker compose up --build
```

Docker olmadan denemek için [Python kurulumunda](#kendi-kodunu-bilgisayarında-incele) paketleri yükledikten sonra `python main.py start app/demo_project --no-browser` komutunu çalıştır.

[Uygulamayı Türkçe aç](http://127.0.0.1:8000/?lang=tr). Varsayılan dil İngilizce. Sağ üstteki **TR** düğmesiyle de Türkçeye geçebilirsin. Tarayıcı dil seçimini hatırlar.

### Bir çalışma süresi neden değişti?

1. Ana sayfada **Bir isteği izle** seçeneğine bas. `handle_request` ile başlayan dört adımlık yol `create_step` işlevine ulaşıyor.
2. `create_step` düğümünü seçip **Kaynak** düğmesine bas. Ek odaklanma gerektiren oturumların 35, diğerlerinin 25 dakika sürdüğünü gör.
3. **Karşılaştır → Örnek değişikliği incele** yolunu aç. Üç seviyede **bir değişiklik, dört çağıran ve bir test** görmen gerekiyor.
4. `test_focus_duration` testini aç. Hem 35 hem de 25 dakikalık senaryoyu denetlediğini doğrula.
5. `create_step` için **Ajan bağlamı hazırla** seçeneğini aç. Örneğin “Süre değişince hangi testleri güncellemeliyim?” yaz. Oluşan notu oku, kopyala veya Markdown olarak indir. Bu adım yapay zekâya istek göndermez.

### İndirimle kargoyu karıştırmadan hatayı bulabilir miyim?

İkinci örnekte fiyatı ve kargoyu hesaplayan iki farklı işlevin adı `total`. İndirim eşiği 100’den 150’ye yükseltilmiş. Eski test, 100 birimlik siparişin 90’a düşmesini bekliyor. Yeni kod 100 döndürüyor.

Aşağıdaki Python kurulumunu tamamladıktan sonra örneği üret.

```sh
python -m tools.example_project ../vg-example
```

Ana sayfadan `../vg-example/checkout.vibegraph.json` dosyasını aç. `store/pricing.py` içindeki `total` değişikliğinden `checkout` işlevine, oradan `test_threshold` testine ulaşabilirsin. `shipping_quote` bu zincirde yer almıyor. [Hatanın nasıl tekrarlanacağını gör](tests/MANUAL_TEST_CHECKLIST.md#checkout-regression).

Aynı örnekte `orderSummary` ara. **Etki** ekranında **JSX dahil** seçeneğini aç. `Price` bileşenini kullanan `Receipt` de grafiğe eklenir. Mavi kesikli çizgi, bir bileşenin JSX içinde kullanıldığını belirtir.

![React bileşenleri, TypeScript işlevi ve test arasındaki bağlantılar](docs/images/multi-language-hero.png)

## Bağlam eklemek ajanıma yardımcı oluyor mu?

[Agent Lab’i Türkçe aç](https://vibegraph.vercel.app/?lab=1&lang=tr). Dört yerel modelden alınmış **216 yanıtı** incelemek için kurulum, kendi projen veya API anahtarı gerekmiyor.

1. **Görev → Sipariş indirimi** seç. Buradaki küçük projede iki ayrı `total` var. Perakende indirimi değişmeli, kurumsal fiyat korunmalı. Telefonda seçenekler **Filtrele ve indir** altında.
2. **Yalın istek**, **Bağlamla** ve **Bağlam + beceri** sonuçlarını kıyasla. Grafiği **Test seçimi** olarak değiştir. Doğru testi bulan bir model yine de yanlış düzenleme önerebilir.
3. **Tüm eşleşen deneyler** bölümünde iki model seç. **Deneme bazında karşılaştır** ile hangi değişikliklerin farklı sonuç verdiğini gör. Her koşulda üç küçük görevin her biri üç kez tekrarlanıyor. Bu ölçümler tek yanıtlık örneklere ait. Gerçek bir projede ajan performansını ayrıca sınamak gerekir.

Qwen2.5-Coder 7B, yanıt biçimini metinle istediğimizde sırasıyla **6/9 → 9/9 → 6/9** doğru düzeltme önerdi. Üç kazanım da aynı sipariş hatasındaydı. JSON şeması kullandığımızda üç koşulda da 7/9 aldı. [Sonuçları ve sınırları incele](docs/agent-lab.tr.md#kayıtlar-ne-gösteriyor).

[![Deneylerde başarı, test seçimi ve token tüketimi](docs/screenshots/11-agent-lab-tr.png)](https://vibegraph.vercel.app/?lab=1&lang=tr)

**Kendi ajanını denemek için** **Projem → Örneği doldur ve ZIP indir** yolunu kullan. Her denemede temiz kopya ve yeni oturum aç. Kabul testini çalıştırıp sonucu elle gir veya JUnit XML dosyasını yerel olarak oku. Aynı görevi başka bir ajanla deneyince raporları karşılaştırabilirsin.

**Bir modeli doğrudan denemek için** **Modeli dene** bölümünden istekleri ve tahmini kullanımı incele. Başlattığında kendi bağlantın üzerinden 3–45 istek gönderilir. Sağlayıcın ücret yansıtabilir. [Türkçe deney rehberi](docs/agent-lab.tr.md) adımları, sonuçları ve sınırları anlatıyor.

## Kendi kodunu bilgisayarında incele

Python 3.12, Node.js 24.15 veya daha yeni bir 24.x sürümü, npm ve Git kurulu olmalı. Komutları VibeGraph klasöründe çalıştır. `../projem` yerine inceleyeceğin dizini yaz.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-runtime.txt
python main.py start ../projem --base HEAD
```

Windows PowerShell’de ortamı `.venv\Scripts\Activate.ps1` ile etkinleştir. İlk açılışta arayüz VibeGraph’ın kendi `explorer/` dizininde derlenir. Tarayıcıda açılan harita proje dosyalarının içeriğini sunmaz. Kaynak görünümü veya canlı açıklama için güvendiğin bir sunucudaki **Projeni yükle** seçeneğini kullan.

- `--base HEAD` ile son commit’ten beri düzenlediğin veya eklediğin dosyaları incele. Git’in izlediği dosyalar ve yok saymadığı yeni dosyalar kapsama girer.
- Commit edilmiş bir dalı karşılaştırmak için uygun yerel dal veya commit’i belirt. `review` varsayılan olarak `HEAD` kullanır. `start`, `snapshot` ve `report` komutları karşılaştırma seçeneği verilmezse tek sürümü açar.
- İki klasörün varsa `python main.py review ../yeni --before ../eski --lang tr` komutuyla Git geçmişi olmadan da karşılaştırabilirsin. İki klasörde proje kökünü aynı seviyeden seç. `--before` seçeneği `start`, `snapshot` ve `report` ile de çalışır.
- Kod değiştiğinde haritayı güncellemek için komutu tekrar çalıştır. Tarayıcının kendiliğinden açılmasını istemiyorsan `--no-browser` ekle.

| İhtiyacın | Komut |
| --- | --- |
| Tarayıcıda açılabilir harita | `python main.py snapshot ../projem --out proje.vibegraph.json` |
| Tek HTML dosyasında çevrimdışı rapor | `python main.py report ../projem --base main --out fark.vibegraph.html` |
| Türkçe inceleme listesi | `python main.py review ../projem --lang tr --depth 3` |
| Araçların okuyabileceği veri | `python main.py review ../projem --format json --out fark.json` |
| Bir hatayla ilgili ajan notu | `python main.py context ../projem --symbol "store/pricing.py:2" --task debug --lang tr --budget 1000` |

`snapshot` komutu Python ortamıyla çalışır. `review` ve `context` için ayrıca Node.js gerekir. Bu iki komut npm paketi indirmeden arayüzle aynı hesaplama kodunu kullanır. HTML görüntüleyiciyi arayüz değişikliklerinden sonra yeniden derlemek için `report` komutuna `--rebuild` ekle.

## Arayüzde yolunu bul

- **Ctrl/⌘ K** ile ad veya `dosya.py:42` biçiminde konum ara. Haritada klavye odağındaki düğümü Enter ya da Boşluk ile incele.
- **Harita** bir dosyaya odaklanır. **Etki** o kodu kullanan yerleri gösterir. **Yol** iki işlev arasındaki en kısa yönlü yolu arar. **Karşılaştır** iki sürümü inceler ve önceki sürümden kaldırılan bağlantıları da gösterir.
- Büyük projelerde tabloyu ara, sırala veya sayfalı haritaya geç. Bağımlılıklar sekmesinden dosyalar arası ilişkileri incele. Haritayı PNG, SVG ya da tekrar açılabilir JSON olarak kaydet.
- **Öğren** kodu hangi sırayla okuyabileceğini önerir. **Ghost Runner** grafikte olası bir yolu canlandırır. Gerçek çalışma sırası farklı olabilir.

## Yapay zekâ ve gizlilik

Agent Lab’in hazır görevleri yalnızca örnek kod kullanır. Kendi proje deneylerin ve JUnit raporların tarayıcıda işlenir. **Özel deney dosyası** talimatlarını ve bağlamını açık metinle saklar. Sonuç raporunda etiketler ve ölçümler bulunur. Paylaşmadan önce etiketleri gözden geçir.

**YZ ayarları** içinden sağlayıcıyı ve modeli seç, API anahtarını girip bağlantıyı denetle. OpenAI, Anthropic, Google Gemini, DeepSeek, Groq, Mistral, Together AI, xAI ve OpenRouter seçenekleri var. Sunucu sahibi yerel Ollama’yı da açabilir. ChatGPT aboneliği tek başına API erişimi sağlamaz. Hazır örnekteki yanıtlar önceden hazırlanmıştır.

- Bilgisayarındaki kodu paylaşmadan incelemek için komut satırını kullan. Harita ve HTML dosyaları proje adını, yolları, sembol adlarını, bağlantıları ve kod parmak izlerini içerebilir. Göndermeden önce gözden geçir.
- Klasör yüklenirken desteklenen kaynak dosyaları sunucuya gider. ZIP bütün olarak gönderilir. Tarayıcı Git’in tüm hariç tutma kurallarını uygulamaz. Geçici kaynaklar varsayılan olarak bir saat sonra zaman aşımına uğrar.
- **Projeyi temizle** tarayıcıdaki kopyayı kaldırır. Sunucudaki geçici dosyaların silinmesi ayrı işler. Sağlayıcı anahtarlarını YZ ayarlarından temizleyebilirsin.
- Canlı YZ işlemlerinde seçilen kod ve ilgili bağlam sunucu üzerinden seçilen sağlayıcıya iletilebilir. Anahtarlar sekme oturumunda tutulur. Yalnızca güvendiğin sunucuları kullan.

## Sonucu nasıl yorumlamalı?

Grafik statik analize dayanır. Çalışma anında seçilen işlevler, dinamik yüklemeler ve bazı framework bağlantıları görünmeyebilir. Yeniden adlandırmalar silme ve ekleme olarak çıkabilir. Bir testin aday gösterilmesi, davranışı gerçekten doğruladığını kanıtlamaz. Testi açıp çalıştır.

Varsayılan yükleme sınırı toplam 25 MiB, kaynak dosyası başına 1 MiB. Web sunucusu 1.500 düğümden sonra özet çıkarır. Taşınabilir haritalar sürüm başına 10.000 düğüm ve 50.000 bağlantıyla, harita dosyası da toplam 15 MiB ile sınırlı. Eksik sonuç uyarısında daha küçük bir klasör seç.

[Sağlayıcılar](docs/providers.md) · [Mimari](docs/architecture.md) · [Araştırma ve gelecek fikirleri](docs/research.md) · [Ajan becerisi](skills/vibegraph-review/SKILL.md) · [AGPL v3 lisansı](LICENSE)
